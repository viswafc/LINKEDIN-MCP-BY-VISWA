import nodemailer from "nodemailer";

export interface OutboundEmail {
  to: string;
  subject: string;
  kind: "verification" | "password_reset";
  token: string;
  createdAt: string;
}

export interface EmailDeliveryAdapter {
  readonly enabled: boolean;
  sendVerification(to: string, token: string): Promise<void>;
  sendPasswordReset(to: string, token: string): Promise<void>;
  getSentEmails(): OutboundEmail[];
  clear(): void;
}

export interface SmtpTransportLike {
  sendMail(mailOptions: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

export interface EmailDeliveryOptions {
  webhookUrl?: string | undefined;
  webhookToken?: string | undefined;
  fromAddress?: string | undefined;
  smtpHost?: string | undefined;
  smtpPort?: number | undefined;
  smtpSecure?: boolean | undefined;
  smtpUser?: string | undefined;
  smtpPass?: string | undefined;
  timeoutMs?: number | undefined;
  maxRetries?: number | undefined;
  retryDelayMs?: number | undefined;
  fetchImpl?: typeof fetch;
  smtpTransport?: SmtpTransportLike;
}

class NonRetryableDeliveryError extends Error {}

function formatEmailBody(payload: OutboundEmail): string {
  if (payload.kind === "verification") {
    return `Verify your LINKEDIN MCP BY VISWA account using this verification token:\n\n${payload.token}\n\nIf you did not create an account, ignore this message.`;
  }
  return `Reset your LINKEDIN MCP BY VISWA password using this reset token:\n\n${payload.token}\n\nIf you did not request a password reset, ignore this message.`;
}

async function withRetries(
  fn: () => Promise<void>,
  maxRetries: number,
  retryDelayMs: number,
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await fn();
      return;
    } catch (err) {
      lastError = err;
      if (err instanceof NonRetryableDeliveryError || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * 2 ** attempt));
    }
  }
  throw lastError;
}

export function createEmailDeliveryAdapter(
  mode: "disabled" | "memory" | "webhook" | "smtp",
  options: EmailDeliveryOptions = {},
): EmailDeliveryAdapter {
  const outbox: OutboundEmail[] = [];
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRetries = options.maxRetries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 250;

  const isResendSmtp =
    mode === "smtp" &&
    !options.smtpTransport &&
    options.smtpHost?.toLowerCase() === "smtp.resend.com" &&
    Boolean(options.smtpPass);

  let transport: SmtpTransportLike | null = options.smtpTransport ?? null;
  if (mode === "smtp" && !transport && !isResendSmtp && options.smtpHost) {
    transport = nodemailer.createTransport({
      host: options.smtpHost,
      port: options.smtpPort ?? 587,
      secure: options.smtpSecure ?? false,
      ...(options.smtpUser && options.smtpPass
        ? { auth: { user: options.smtpUser, pass: options.smtpPass } }
        : {}),
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
    });
  }

  async function deliverOnce(payload: OutboundEmail): Promise<void> {
    if (mode === "webhook") {
      if (!options.webhookUrl) {
        throw new NonRetryableDeliveryError(
          "EMAIL_WEBHOOK_URL is required for webhook email delivery",
        );
      }
      const response = await fetchFn(options.webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(options.webhookToken ? { Authorization: `Bearer ${options.webhookToken}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const err = new Error(`Email webhook returned HTTP ${response.status}`);
        if (response.status >= 400 && response.status < 500) {
          throw new NonRetryableDeliveryError(err.message);
        }
        throw err;
      }
      return;
    }

    if (mode === "smtp") {
      if (isResendSmtp) {
        if (!options.fromAddress || !options.smtpPass) {
          throw new NonRetryableDeliveryError(
            "EMAIL_FROM and SMTP_PASS (Resend API key) are required for Resend email delivery",
          );
        }
        // Render Free blocks outbound SMTP ports; use Resend's HTTPS API with the same API key.
        const response = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${options.smtpPass}`,
          },
          body: JSON.stringify({
            from: options.fromAddress,
            to: [payload.to],
            subject: payload.subject,
            text: formatEmailBody(payload),
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          const err = new Error(`Resend API returned HTTP ${response.status}`);
          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw new NonRetryableDeliveryError(err.message);
          }
          throw err;
        }
        return;
      }
      if (!transport || !options.fromAddress) {
        throw new NonRetryableDeliveryError(
          "SMTP_HOST and EMAIL_FROM are required for SMTP email delivery",
        );
      }
      await transport.sendMail({
        from: options.fromAddress,
        to: payload.to,
        subject: payload.subject,
        text: formatEmailBody(payload),
      });
    }
  }

  async function deliver(payload: OutboundEmail): Promise<void> {
    if (mode === "disabled") return;
    if (mode === "memory") {
      outbox.push(payload);
      return;
    }
    await withRetries(() => deliverOnce(payload), maxRetries, retryDelayMs);
  }

  return {
    enabled: mode !== "disabled",

    async sendVerification(to: string, token: string): Promise<void> {
      await deliver({
        to,
        subject: "Verify your LINKEDIN MCP BY VISWA account",
        kind: "verification",
        token,
        createdAt: new Date().toISOString(),
      });
    },

    async sendPasswordReset(to: string, token: string): Promise<void> {
      await deliver({
        to,
        subject: "Reset your LINKEDIN MCP BY VISWA password",
        kind: "password_reset",
        token,
        createdAt: new Date().toISOString(),
      });
    },

    getSentEmails(): OutboundEmail[] {
      return [...outbox];
    },

    clear(): void {
      outbox.length = 0;
    },
  };
}
