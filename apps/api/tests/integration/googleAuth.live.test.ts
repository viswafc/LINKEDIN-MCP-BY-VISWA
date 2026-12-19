import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp, type AppInstance } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import {
  createGoogleOidcProvider,
  type GoogleIdentityClaims,
  type GoogleOidcProvider,
} from "../../src/modules/auth/googleOidcProvider.js";

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)("Google Sign-In OIDC & Account Linking", () => {
  let db: DatabaseClient;
  let appInstance: AppInstance;
  let unconfiguredApp: AppInstance;
  const createdUserIds: string[] = [];

  let nextClaims: GoogleIdentityClaims = {
    sub: `google-sub-${randomBytes(6).toString("hex")}`,
    email: `guser-${randomBytes(4).toString("hex")}@example.com`,
    emailVerified: true,
    displayName: "Google Test User",
  };

  const mockGoogleProvider: GoogleOidcProvider = {
    isConfigured: true,
    buildAuthorizationUrl: ({ state, nonce, codeChallenge }) => {
      const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      url.searchParams.set("client_id", "test-google-client-id");
      url.searchParams.set("redirect_uri", "http://127.0.0.1:3000/api/v1/auth/google/callback");
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", "openid email profile");
      url.searchParams.set("state", state);
      url.searchParams.set("nonce", nonce);
      url.searchParams.set("code_challenge", codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      return url.toString();
    },
    exchangeCodeAndVerifyIdToken: async () => nextClaims,
  };

  beforeAll(async () => {
    const baseEnv = {
      NODE_ENV: "test",
      DATABASE_URL: testDbUrl,
      TEST_DATABASE_URL: testDbUrl,
      EMAIL_DELIVERY_MODE: "memory",
      SESSION_SECRET: "s".repeat(32),
      JWT_SIGNING_SECRET: "j".repeat(32),
      CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString("base64"),
    };
    const config = parseEnv({
      ...baseEnv,
      GOOGLE_CLIENT_ID: "test-google-client-id",
      GOOGLE_CLIENT_SECRET: "test-google-client-secret",
    });
    const unconfiguredConfig = parseEnv(baseEnv);

    db = createDatabaseClient(testDbUrl!);
    await db.prisma!.$connect();

    appInstance = createApp({
      config,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      db,
      googleOidcProvider: mockGoogleProvider,
    });
    unconfiguredApp = createApp({
      config: unconfiguredConfig,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      db,
    });
  });

  afterAll(async () => {
    if (db.prisma && createdUserIds.length > 0) {
      await db.prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await appInstance.mcpRuntime?.close();
    await unconfiguredApp.mcpRuntime?.close();
    await db.disconnect();
  });

  it("fails closed with 503 when Google Sign-In is unconfigured", async () => {
    const res = await request(unconfiguredApp.app)
      .get("/api/v1/auth/google/start?mode=signin")
      .expect(503);
    expect(res.body.error.code).toBe("CONFIGURATION_UNAVAILABLE");
  });

  it("registers, signs in, rejects state replay, prevents unsafe auto-link, links/unlinks, and deletes Google-only account", async () => {
    const startRes = await request(appInstance.app)
      .get("/api/v1/auth/google/start?mode=signin&format=json")
      .expect(200);
    const authUrl = new URL(startRes.body.authorizationUrl as string);
    expect(authUrl.searchParams.get("scope")).toBe("openid email profile");
    expect(authUrl.searchParams.get("code_challenge_method")).toBe("S256");
    const state = authUrl.searchParams.get("state")!;

    // Callback creates new Google user & sets session cookie
    const agent = request.agent(appInstance.app);
    const cbRes = await agent
      .get(`/api/v1/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`)
      .expect(302);
    expect(cbRes.headers["location"]).toContain("/account?google=connected");

    const meRes = await agent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
    expect(meRes.body.user.email).toBe(nextClaims.email);
    expect(meRes.body.user.emailVerified).toBe(true);
    expect(meRes.body.user.googleLinked).toBe(true);
    expect(meRes.body.user.hasPassword).toBe(false);
    const googleUserId = meRes.body.user.id as string;
    createdUserIds.push(googleUserId);

    // State replay must be rejected
    const replayRes = await request(appInstance.app)
      .get(`/api/v1/auth/google/callback?code=auth-code-1&state=${encodeURIComponent(state)}`)
      .expect(302);
    expect(replayRes.headers["location"]).toContain("googleError=");

    // Cannot unlink Google when account has no password
    await agent
      .delete("/api/v1/auth/google/link")
      .set("x-csrf-token", meRes.body.csrfToken)
      .expect(409);

    // Delete Google-only account using "DELETE" confirmation
    await agent
      .delete("/api/v1/auth/account")
      .set("x-csrf-token", meRes.body.csrfToken)
      .send({ password: "DELETE" })
      .expect(200);

    // Register password user and verify unsafe auto-link is blocked on SIGNIN
    const pwEmail = `pw-${randomBytes(4).toString("hex")}@example.com`;
    const pwAgent = request.agent(appInstance.app);
    const regRes = await pwAgent
      .post("/api/v1/auth/register")
      .send({ email: pwEmail, password: "StrongPassword123!", displayName: "PW User" })
      .expect(201);
    createdUserIds.push(regRes.body.user.id);

    nextClaims = {
      sub: `google-sub-${randomBytes(6).toString("hex")}`,
      email: pwEmail,
      emailVerified: true,
      displayName: "Attacker Name",
    };

    const collisionStart = await request(appInstance.app)
      .get("/api/v1/auth/google/start?mode=signin&format=json")
      .expect(200);
    const collisionState = new URL(collisionStart.body.authorizationUrl).searchParams.get("state")!;
    const collisionCb = await request(appInstance.app)
      .get(`/api/v1/auth/google/callback?code=c2&state=${encodeURIComponent(collisionState)}`)
      .expect(302);
    expect(decodeURIComponent(collisionCb.headers["location"]!)).toContain(
      "already exists. Sign in with your password first",
    );

    // Unauthenticated mode=link must fail with 401
    await request(appInstance.app).get("/api/v1/auth/google/start?mode=link").expect(401);

    // Authenticated mode=link succeeds and allows subsequent unlink
    const linkStart = await pwAgent
      .get("/api/v1/auth/google/start?mode=link&format=json")
      .expect(200);
    const linkState = new URL(linkStart.body.authorizationUrl).searchParams.get("state")!;
    const linkCb = await pwAgent
      .get(`/api/v1/auth/google/callback?code=c3&state=${encodeURIComponent(linkState)}`)
      .expect(302);
    expect(linkCb.headers["location"]).toContain("/account?google=linked");

    const meLinked = await pwAgent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
    expect(meLinked.body.user.googleLinked).toBe(true);
    expect(meLinked.body.user.hasPassword).toBe(true);

    const unlinkRes = await pwAgent
      .delete("/api/v1/auth/google/link")
      .set("x-csrf-token", meLinked.body.csrfToken)
      .expect(200);
    expect(unlinkRes.body.user.googleLinked).toBe(false);
  });

  it("validates Google OIDC ID token issuer, audience, nonce, and email_verified claims", async () => {
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const jwk = await exportJWK(publicKey);
    jwk.kid = "google-test-kid";
    jwk.alg = "RS256";
    jwk.use = "sig";

    const cfg = parseEnv({
      NODE_ENV: "test",
      GOOGLE_CLIENT_ID: "my-google-client-id",
      GOOGLE_CLIENT_SECRET: "my-google-client-secret",
    });

    async function makeIdToken(claims: Record<string, unknown>) {
      return new SignJWT(claims)
        .setProtectedHeader({ alg: "RS256", kid: "google-test-kid" })
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(privateKey);
    }

    const validJwt = await makeIdToken({
      iss: "https://accounts.google.com",
      aud: "my-google-client-id",
      sub: "g-123",
      email: "User@Example.com",
      email_verified: true,
      nonce: "n-1",
      name: "Test Google",
    });

    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("oauth2/v3/certs")) {
        return new Response(JSON.stringify({ keys: [jwk] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ id_token: validJwt }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    // Note: jose createRemoteJWKSet uses global fetch; stub global fetch briefly for JWKS verification
    vi.stubGlobal("fetch", fetchMock);
    try {
      const provider = createGoogleOidcProvider(cfg, {
        fetchImpl: fetchMock as unknown as typeof fetch,
      });
      const verified = await provider.exchangeCodeAndVerifyIdToken({
        code: "c1",
        codeVerifier: "v1",
        expectedNonce: "n-1",
      });
      expect(verified.sub).toBe("g-123");
      expect(verified.email).toBe("user@example.com");

      // Nonce mismatch must fail
      await expect(
        provider.exchangeCodeAndVerifyIdToken({
          code: "c1",
          codeVerifier: "v1",
          expectedNonce: "wrong-nonce",
        }),
      ).rejects.toThrow("nonce mismatch");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
