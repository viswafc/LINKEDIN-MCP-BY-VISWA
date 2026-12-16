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

export interface WebhookEmailOptions {
  webhookUrl?: string | undefined;
  webhookToken?: string | undefined;
  fetchImpl?: typeof fetch;
}

export function createEmailDeliveryAdapter(
  mode: "disabled" | "memory" | "webhook",
  options: WebhookEmailOptions = {},
): EmailDeliveryAdapter {
  const outbox: OutboundEmail[] = [];
  const fetchFn = options.fetchImpl ?? fetch;

  async function deliver(payload: OutboundEmail): Promise<void> {
    if (mode === "disabled") return;
    if (mode === "memory") {
      outbox.push(payload);
      return;
    }
    if (!options.webhookUrl) {
      throw new Error("EMAIL_WEBHOOK_URL is required for webhook email delivery");
    }
    const response = await fetchFn(options.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(options.webhookToken ? { Authorization: `Bearer ${options.webhookToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      throw new Error(`Email webhook returned HTTP ${response.status}`);
    }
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
