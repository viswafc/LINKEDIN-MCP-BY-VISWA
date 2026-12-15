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

export function createEmailDeliveryAdapter(mode: "disabled" | "memory"): EmailDeliveryAdapter {
  const outbox: OutboundEmail[] = [];

  return {
    enabled: mode === "memory",

    async sendVerification(to: string, token: string): Promise<void> {
      if (mode !== "memory") return;
      outbox.push({
        to,
        subject: "Verify your LINKEDIN MCP BY VISWA account",
        kind: "verification",
        token,
        createdAt: new Date().toISOString(),
      });
    },

    async sendPasswordReset(to: string, token: string): Promise<void> {
      if (mode !== "memory") return;
      outbox.push({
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
