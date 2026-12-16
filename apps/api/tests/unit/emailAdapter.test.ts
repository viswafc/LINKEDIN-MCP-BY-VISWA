import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../src/config/env.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";

describe("Production Email Delivery Adapter (SMTP & Webhook)", () => {
  it("supports disabled and memory modes", async () => {
    const disabled = createEmailDeliveryAdapter("disabled");
    expect(disabled.enabled).toBe(false);
    await expect(disabled.sendVerification("a@example.com", "tok1")).resolves.toBeUndefined();

    const memory = createEmailDeliveryAdapter("memory");
    expect(memory.enabled).toBe(true);
    await memory.sendVerification("a@example.com", "tok1");
    await memory.sendPasswordReset("b@example.com", "tok2");
    expect(memory.getSentEmails()).toHaveLength(2);
    memory.clear();
    expect(memory.getSentEmails()).toHaveLength(0);
  });

  it("retries transient 5xx webhook failures and fails fast on 4xx", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("err", { status: 503 }))
      .mockResolvedValueOnce(new Response("ok", { status: 202 }));

    const webhook = createEmailDeliveryAdapter("webhook", {
      webhookUrl: "https://hooks.example.com/mail",
      webhookToken: "secret-tok",
      maxRetries: 2,
      retryDelayMs: 5,
      fetchImpl: fetchMock,
    });

    await webhook.sendVerification("u@example.com", "verify-123");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const fetch400 = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("bad request", { status: 400 }));
    const webhook400 = createEmailDeliveryAdapter("webhook", {
      webhookUrl: "https://hooks.example.com/mail",
      maxRetries: 2,
      retryDelayMs: 5,
      fetchImpl: fetch400,
    });
    await expect(webhook400.sendPasswordReset("u@example.com", "rst-1")).rejects.toThrow(/400/);
    expect(fetch400).toHaveBeenCalledTimes(1);
  });

  it("handles webhook timeouts and exhausted retries", async () => {
    const fetchTimeout = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException("The operation was aborted", "TimeoutError"));
    const adapter = createEmailDeliveryAdapter("webhook", {
      webhookUrl: "https://hooks.example.com/mail",
      maxRetries: 1,
      retryDelayMs: 5,
      timeoutMs: 500,
      fetchImpl: fetchTimeout,
    });
    await expect(adapter.sendVerification("u@example.com", "tok")).rejects.toThrow(/aborted/i);
    expect(fetchTimeout).toHaveBeenCalledTimes(2);
  });

  it("delivers verification and password reset emails via SMTP with retry", async () => {
    const sendMail = vi
      .fn()
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce({ messageId: "msg-1" });

    const smtp = createEmailDeliveryAdapter("smtp", {
      fromAddress: "no-reply@example.com",
      smtpHost: "smtp.example.com",
      smtpPort: 587,
      maxRetries: 1,
      retryDelayMs: 5,
      smtpTransport: { sendMail },
    });

    await smtp.sendVerification("user@example.com", "verify-tok-1");
    await smtp.sendPasswordReset("user@example.com", "reset-tok-1");
    expect(sendMail).toHaveBeenCalledTimes(3);
    expect(sendMail.mock.calls[0]?.[0]).toMatchObject({
      from: "no-reply@example.com",
      to: "user@example.com",
    });
  });

  it("fails closed in production when EMAIL_DELIVERY_MODE=smtp lacks SMTP_HOST or EMAIL_FROM", async () => {
    const baseProd = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
      APP_BASE_URL: "https://mcp.example.com",
      CORS_ALLOWED_ORIGINS: "https://app.example.com",
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
      CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      MCP_ENABLED: "false",
      EMAIL_DELIVERY_MODE: "smtp",
    };

    expect(() => parseEnv(baseProd)).toThrow(/SMTP_HOST/);
    expect(() => parseEnv({ ...baseProd, SMTP_HOST: "smtp.example.com" })).toThrow(/EMAIL_FROM/);

    const smtpUnconfigured = createEmailDeliveryAdapter("smtp", {});
    await expect(smtpUnconfigured.sendVerification("u@example.com", "t")).rejects.toThrow(
      /SMTP_HOST/,
    );

    const smtpAuth = createEmailDeliveryAdapter("smtp", {
      smtpHost: "127.0.0.1",
      smtpPort: 465,
      smtpSecure: true,
      smtpUser: "user",
      smtpPass: "pass",
      fromAddress: "no-reply@example.com",
      maxRetries: 0,
      timeoutMs: 500,
    });
    expect(smtpAuth.enabled).toBe(true);
  });
});
