import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";
import { createCredentialVault } from "../../src/security/credentialVault.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

describe("Phase 7 Production Readiness & Hardening", () => {
  it("enforces strict production environment validation rules", () => {
    const validKey = randomBytes(32).toString("base64");
    const secret = randomBytes(32).toString("hex");

    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        HOST: "0.0.0.0",
        APP_BASE_URL: "https://mcp.example.com",
        WEB_BASE_URL: "https://app.example.com",
        DATABASE_URL: "postgresql://u:p@db:5432/prod?schema=public",
        CORS_ALLOWED_ORIGINS: "https://app.example.com",
        SESSION_SECRET: secret,
        JWT_SIGNING_SECRET: secret,
        CREDENTIAL_ENCRYPTION_KEY: validKey,
        MCP_ENABLED: "true",
        MCP_REQUIRE_AUTH: "true",
        EMAIL_DELIVERY_MODE: "webhook",
      }),
    ).toThrow(/EMAIL_WEBHOOK_URL/);

    const okProd = parseEnv({
      NODE_ENV: "production",
      HOST: "0.0.0.0",
      APP_BASE_URL: "https://mcp.example.com",
      WEB_BASE_URL: "https://app.example.com",
      DATABASE_URL: "postgresql://u:p@db:5432/prod?schema=public",
      CORS_ALLOWED_ORIGINS: "https://app.example.com",
      SESSION_SECRET: secret,
      JWT_SIGNING_SECRET: secret,
      CREDENTIAL_ENCRYPTION_KEY: validKey,
      MCP_ENABLED: "true",
      MCP_REQUIRE_AUTH: "true",
      EMAIL_DELIVERY_MODE: "webhook",
      EMAIL_WEBHOOK_URL: "https://hooks.example.com/mail",
      SCHEDULER_POLL_MS: "30000",
    });

    expect(okProd.NODE_ENV).toBe("production");
    expect(okProd.SCHEDULER_POLL_MS).toBe(30_000);
  });

  it("supports credential vault key-version rotation with strict AAD binding", () => {
    const keyV1 = randomBytes(32).toString("base64");
    const keyV2 = randomBytes(32).toString("base64");

    const vaultV1 = createCredentialVault({ keyBase64: keyV1, keyVersion: 1 });
    const vaultV2 = createCredentialVault({ keyBase64: keyV2, keyVersion: 2 });

    const aadV1 = "user:u1|account:a1|v1";
    const aadV2 = "user:u1|account:a1|v2";

    const encV1 = vaultV1.encrypt("li-secret-token-rotation", aadV1);
    const plaintext = vaultV1.decrypt(encV1, aadV1);
    const encV2 = vaultV2.encrypt(plaintext, aadV2);

    expect(vaultV2.decrypt(encV2, aadV2)).toBe("li-secret-token-rotation");
    expect(() => vaultV1.decrypt(encV2, aadV2)).toThrow();
  });

  it("retains critical PostgreSQL indexes and non-root Dockerfile configuration", () => {
    const schema = fs.readFileSync(path.join(repoRoot, "prisma/schema.prisma"), "utf8");
    expect(schema).toContain("@@index([ownerUserId, status, updatedAt(sort: Desc)])");
    expect(schema).toContain("@@index([status, scheduledForUtc])");
    expect(schema).toContain("@@index([status, leaseExpiresAt])");
    expect(schema).toContain("@@index([status, createdAt])");
    expect(schema).toContain("@@index([userId, createdAt(sort: Desc)])");

    const dockerfile = fs.readFileSync(path.join(repoRoot, "Dockerfile"), "utf8");
    expect(dockerfile).toContain("USER appuser");
    expect(dockerfile).toContain("HEALTHCHECK");
    expect(dockerfile).toContain("nginxinc/nginx-unprivileged");
  });
});
