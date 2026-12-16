import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import { errorHandler } from "../../src/middleware/errorHandler.js";
import { createAuditService } from "../../src/modules/audit/audit.service.js";
import { createAuthService } from "../../src/modules/auth/auth.service.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";
import { createLinkedInService } from "../../src/modules/linkedin/linkedin.service.js";
import { createLinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import { createOAuth21Service } from "../../src/modules/oauth21/oauth21.service.js";
import { createCredentialVault } from "../../src/security/credentialVault.js";
import { verifyPkceS256 } from "../../src/security/cryptoTokens.js";

describe("Security Helpers & Error Handler", () => {
  it("creates disabled email adapter that performs safe no-ops", async () => {
    const adapter = createEmailDeliveryAdapter("disabled");
    expect(adapter.enabled).toBe(false);
    await expect(adapter.sendVerification("a@example.com", "tok")).resolves.toBeUndefined();
    await expect(adapter.sendPasswordReset("a@example.com", "tok")).resolves.toBeUndefined();
  });

  it("rejects mismatched PKCE verifier lengths cleanly", () => {
    expect(verifyPkceS256("short", "wrong-challenge-length")).toBe(false);
  });

  it("handles unexpected non-AppError exceptions without leaking internals", async () => {
    const app = express();
    app.get("/boom", () => {
      throw new Error("Sensitive internal stack details");
    });
    app.use(errorHandler(createLogger({ level: "silent", nodeEnv: "test" })));

    const res = await request(app).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_ERROR");
    expect(JSON.stringify(res.body)).not.toContain("Sensitive internal stack details");
  });

  it("fails safely with 503 DATABASE_UNAVAILABLE when prisma is null across services", async () => {
    const config = parseEnv({ NODE_ENV: "test" });
    const audit = createAuditService(null);
    const emailAdapter = createEmailDeliveryAdapter("disabled");
    const authService = createAuthService({ prisma: null, config, audit, emailAdapter });
    const vault = createCredentialVault({ keyBase64: undefined, keyVersion: 1 });
    const linkedInService = createLinkedInService({
      prisma: null,
      config,
      vault,
      provider: createLinkedInProviderAdapter(),
      audit,
    });
    const oauth21Service = createOAuth21Service({ prisma: null, config, vault, audit });

    await expect(authService.authenticateSession("tok")).rejects.toThrow(
      /Database is not configured/,
    );
    await expect(linkedInService.listAccounts("u1")).rejects.toThrow(/Database is not configured/);
    await expect(oauth21Service.listUserGrants("u1")).rejects.toThrow(/Database is not configured/);
    await expect(
      audit.record({ eventType: "LOGIN_FAILED", actorType: "SYSTEM", outcome: "FAILURE" }),
    ).resolves.toBeUndefined();

    await expect(oauth21Service.tokenVerifier.verifyAccessToken("invalid-jwt")).rejects.toThrow();
  });

  it("rejects non-S256 PKCE method in OAuth21Service", async () => {
    const config = parseEnv({ NODE_ENV: "test" });
    const audit = createAuditService(null);
    const oauth21Service = createOAuth21Service({
      prisma: {} as never,
      config,
      vault: createCredentialVault({ keyBase64: undefined, keyVersion: 1 }),
      audit,
    });
    await expect(
      oauth21Service.createAuthorizationCode({
        userId: "u1",
        clientId: "c1",
        redirectUri: "http://127.0.0.1:8080/cb",
        resource: config.effectiveMcpResourceUrl,
        scopes: ["account:read"],
        codeChallenge: "x".repeat(43),
        codeChallengeMethod: "plain",
      }),
    ).rejects.toThrow(/S256/);

    await expect(
      oauth21Service.tokenVerifier.verifyAccessToken("eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1MSJ9.sig"),
    ).rejects.toThrow();
  });

  it("handles AppError in errorHandler with safe structured JSON", async () => {
    const { AppError } = await import("../../src/core/errors.js");
    const app = express();
    app.get("/app-err", () => {
      throw new AppError({
        statusCode: 403,
        code: "FORBIDDEN",
        message: "Access denied",
        details: { resource: "account" },
      });
    });
    app.use(errorHandler(createLogger({ level: "silent", nodeEnv: "test" })));

    const res = await request(app).get("/app-err");
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");

    const prodLogger = createLogger({ level: "info", nodeEnv: "production" });
    expect(prodLogger.level).toBe("info");
    const devLogger = createLogger({ level: "debug", nodeEnv: "development" });
    expect(devLogger.level).toBe("debug");
  });
});
