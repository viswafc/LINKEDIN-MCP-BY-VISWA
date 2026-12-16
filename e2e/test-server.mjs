/* global process, URL */
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import express from "express";
import { createApp } from "../apps/api/dist/app.js";
import { parseEnv } from "../apps/api/dist/config/env.js";
import { createDatabaseClient } from "../apps/api/dist/infrastructure/database.js";
import { createLogger } from "../apps/api/dist/infrastructure/logger.js";
import { createEmailDeliveryAdapter } from "../apps/api/dist/modules/auth/emailAdapter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];
if (!testDbUrl) {
  throw new Error("TEST_DATABASE_URL or DATABASE_URL is required for E2E test server");
}

const config = parseEnv({
  NODE_ENV: "test",
  PORT: "3000",
  HOST: "127.0.0.1",
  APP_BASE_URL: "http://127.0.0.1:3000",
  WEB_BASE_URL: "http://127.0.0.1:5173",
  CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173,http://localhost:5173",
  RATE_LIMIT_MAX_REQUESTS: "2000",
  TEST_DATABASE_URL: testDbUrl,
  SESSION_SECRET: process.env["SESSION_SECRET"] ?? randomBytes(32).toString("hex"),
  JWT_SIGNING_SECRET: process.env["JWT_SIGNING_SECRET"] ?? randomBytes(32).toString("hex"),
  CREDENTIAL_ENCRYPTION_KEY:
    process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? randomBytes(32).toString("base64"),
  EMAIL_DELIVERY_MODE: "memory",
  LINKEDIN_CLIENT_ID: "e2e-mock-client-id",
  LINKEDIN_CLIENT_SECRET: "e2e-mock-client-secret",
  LINKEDIN_REDIRECT_URI: "http://127.0.0.1:3000/api/v1/linkedin/oauth/callback",
  LINKEDIN_LIVE_PUBLISH_ENABLED: "false",
  MCP_ENABLED: "true",
  MCP_REQUIRE_AUTH: "true",
  MCP_ALLOWED_HOSTS: "127.0.0.1,localhost",
});

const logger = createLogger({ level: "warn", nodeEnv: "test" });
const db = createDatabaseClient(testDbUrl);
const emailAdapter = createEmailDeliveryAdapter("memory");

let nextOutcome = {
  kind: "PUBLISHED",
  providerPostId: "urn:li:share:e2e-mock-1",
  statusCode: 201,
  requestId: "li-e2e-req-1",
};

let mediaCounter = 0;

const mockOAuthProvider = {
  buildAuthorizationUrl(params) {
    const url = new URL("http://127.0.0.1:3000/__test/linkedin-consent");
    url.searchParams.set("state", params.state);
    url.searchParams.set("redirect_uri", params.redirectUri);
    return url.toString();
  },
  async exchangeAuthorizationCode(params) {
    return {
      access_token: `mock-e2e-li-token-${params.code}`,
      expires_in: 5_184_000,
      scope: "openid profile email w_member_social",
    };
  },
  async fetchUserInfo(accessToken) {
    const suffix = accessToken.slice(-8);
    return {
      sub: `e2e-sub-${suffix}`,
      name: "E2E LinkedIn Member",
      email: "e2e-linkedin@example.com",
    };
  },
};

const mockPublishingProvider = {
  isLiveHttpProvider: false,
  async publishTextPost() {
    return nextOutcome;
  },
};

const mockMediaProvider = {
  isLiveHttpProvider: false,
  async initializeUpload(input) {
    mediaCounter += 1;
    const kind = input.mediaType.toLowerCase();
    return {
      uploadUrl: `https://mock-linkedin-upload.example/e2e/${mediaCounter}`,
      assetUrn: `urn:li:${kind}:e2e-${mediaCounter}`,
    };
  },
};

const instance = createApp({
  config,
  logger,
  db,
  emailAdapter,
  linkedInProvider: mockOAuthProvider,
  linkedInPublishingProvider: mockPublishingProvider,
  linkedInMediaProvider: mockMediaProvider,
});

const outer = express();
outer.use(express.json());

outer.get("/__test/linkedin-consent", (req, res) => {
  const state = String(req.query["state"] ?? "");
  const code = `e2e-code-${Date.now()}`;
  const callbackUrl = `/api/v1/linkedin/oauth/callback?state=${encodeURIComponent(state)}&code=${encodeURIComponent(code)}`;
  res.status(200).type("html").send(`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Mocked LinkedIn OAuth Consent</title></head>
<body style="font-family:sans-serif;padding:2rem;">
  <h1>Mocked LinkedIn OAuth Consent Screen</h1>
  <p>Scopes requested: openid, profile, email, w_member_social</p>
  <a id="approve-oauth" href="${callbackUrl}" style="display:inline-block;padding:0.75rem 1.25rem;background:#0a66c2;color:#fff;text-decoration:none;border-radius:6px;">
    Allow Mocked Connection
  </a>
</body>
</html>`);
});

outer.get("/__test/emails", (_req, res) => {
  res.status(200).json({ emails: emailAdapter.getSentEmails() });
});

outer.post("/__test/publish-mode", (req, res) => {
  const mode = req.body?.mode;
  if (mode === "FAILED") {
    nextOutcome = {
      kind: "FAILED",
      errorCategory: "PROVIDER_UNAVAILABLE",
      statusCode: 503,
      requestId: "li-e2e-err",
      safeMessage: "Simulated provider rejection in E2E",
    };
  } else {
    nextOutcome = {
      kind: "PUBLISHED",
      providerPostId: `urn:li:share:e2e-${Date.now()}`,
      statusCode: 201,
      requestId: "li-e2e-req",
    };
  }
  res.status(200).json({ status: "ok", mode: nextOutcome.kind });
});

outer.post("/__test/tick-scheduler", async (_req, res) => {
  const futureAsOf = new Date(Date.now() + 7 * 24 * 60 * 60_000);
  const processed = await instance.schedulingService.processDueSchedules(futureAsOf);
  res.status(200).json({ processed });
});

outer.post("/__test/cleanup", async (req, res) => {
  const prefix = String(req.body?.prefix ?? "e2e-");
  if (db.prisma) {
    const users = await db.prisma.user.findMany({
      where: { email: { startsWith: prefix } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    if (userIds.length > 0) {
      await db.prisma.scheduledPublication.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.mediaAsset.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.publicationAttempt.deleteMany({
        where: { publication: { ownerUserId: { in: userIds } } },
      });
      await db.prisma.publication.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.idempotencyRecord.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.publicationApproval.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.postDraft.updateMany({
        where: { ownerUserId: { in: userIds } },
        data: { currentVersionId: null },
      });
      await db.prisma.postDraftVersion.deleteMany({
        where: { draft: { ownerUserId: { in: userIds } } },
      });
      await db.prisma.postDraft.deleteMany({ where: { ownerUserId: { in: userIds } } });
      await db.prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    emailAdapter.clear();
  }
  res.status(200).json({ cleaned: true });
});

outer.use(instance.app);

const server = outer.listen(3000, "127.0.0.1", () => {
  process.stdout.write("E2E test server listening on http://127.0.0.1:3000\n");
});

process.on("SIGINT", async () => {
  server.close();
  await instance.mcpRuntime.close();
  await db.disconnect();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  server.close();
  await instance.mcpRuntime.close();
  await db.disconnect();
  process.exit(0);
});
