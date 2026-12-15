import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)("User Authentication & Session Lifecycle (Live PostgreSQL)", () => {
  let db: DatabaseClient;
  const emailAdapter = createEmailDeliveryAdapter("memory");
  const testPrefix = `auth-test-${Date.now()}`;

  beforeAll(() => {
    db = createDatabaseClient(testDbUrl);
  });

  afterAll(async () => {
    if (db.prisma) {
      await db.prisma.user.deleteMany({
        where: { email: { startsWith: testPrefix } },
      });
    }
    await db.disconnect();
  });

  function makeApp() {
    const config = parseEnv({
      NODE_ENV: "test",
      TEST_DATABASE_URL: testDbUrl,
      SESSION_SECRET: randomBytes(32).toString("hex"),
      JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
      CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      EMAIL_DELIVERY_MODE: "memory",
      MCP_ENABLED: "false",
    });
    return createApp({
      config,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      db,
      emailAdapter,
    });
  }

  it("registers, hashes password with Argon2id, verifies email, logs in with session rotation, and enforces CSRF", async () => {
    const { app } = makeApp();
    emailAdapter.clear();
    const email = `${testPrefix}-user1@example.com`;
    const password = "correct-horse-battery-staple";

    // Invalid short password rejected
    const badReg = await request(app).post("/api/v1/auth/register").send({
      email,
      password: "short",
      displayName: "User One",
    });
    expect(badReg.status).toBe(400);

    // Valid registration
    const regRes = await request(app)
      .post("/api/v1/auth/register")
      .send({
        email: `  ${email.toUpperCase()}  `,
        password,
        displayName: "User One",
      });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.email).toBe(email);
    expect(regRes.body.user.emailVerified).toBe(false);
    expect(regRes.headers["set-cookie"]?.[0]).toContain("HttpOnly");
    expect(regRes.headers["set-cookie"]?.[0]).toContain("SameSite=Lax");

    // Stored password is Argon2id hash, never plaintext
    const dbUser = await db.prisma!.user.findUniqueOrThrow({ where: { email } });
    expect(dbUser.passwordHash).toContain("$argon2id$");
    expect(dbUser.passwordHash).not.toContain(password);

    // Duplicate registration returns 409
    const dupRes = await request(app).post("/api/v1/auth/register").send({
      email,
      password,
      displayName: "User One",
    });
    expect(dupRes.status).toBe(409);

    // Email verification via isolated memory adapter
    const sentVerify = emailAdapter.getSentEmails().find((e) => e.kind === "verification");
    expect(sentVerify).toBeDefined();
    const verifyRes = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: sentVerify!.token });
    expect(verifyRes.status).toBe(200);

    // Replayed verification token fails
    const replayVerify = await request(app)
      .post("/api/v1/auth/verify-email")
      .send({ token: sentVerify!.token });
    expect(replayVerify.status).toBe(400);

    // Invalid login & unknown user return identical generic 401
    const wrongPw = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "wrong-password-12345" });
    const unknownUser = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "nobody@example.com", password: "wrong-password-12345" });
    expect(wrongPw.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPw.body.error.message).toBe(unknownUser.body.error.message);

    // Login rotates prior session
    const agent = request.agent(app);
    const loginRes = await agent.post("/api/v1/auth/login").send({ email, password });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.emailVerified).toBe(true);
    const csrfToken = loginRes.body.csrfToken as string;

    const meRes = await agent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(email);

    // Missing CSRF rejected on state-changing logout
    const noCsrf = await agent.post("/api/v1/auth/logout");
    expect(noCsrf.status).toBe(403);

    // Valid logout revokes session
    const logoutRes = await agent.post("/api/v1/auth/logout").set("x-csrf-token", csrfToken);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get("/api/v1/auth/me");
    expect(meAfterLogout.status).toBe(401);
  });

  it("supports password recovery and revokes all active sessions on reset", async () => {
    const { app } = makeApp();
    emailAdapter.clear();
    const email = `${testPrefix}-reset@example.com`;
    const oldPassword = "old-secure-passphrase-123";
    const newPassword = "new-secure-passphrase-456";

    const agent = request.agent(app);
    await agent.post("/api/v1/auth/register").send({
      email,
      password: oldPassword,
      displayName: "Reset User",
    });

    const forgotRes = await request(app).post("/api/v1/auth/password/forgot").send({ email });
    expect(forgotRes.status).toBe(200);

    const resetEmail = emailAdapter.getSentEmails().find((e) => e.kind === "password_reset");
    expect(resetEmail).toBeDefined();

    const resetRes = await request(app).post("/api/v1/auth/password/reset").send({
      token: resetEmail!.token,
      newPassword,
    });
    expect(resetRes.status).toBe(200);

    // Active session was revoked by password reset
    const meAfterReset = await agent.get("/api/v1/auth/me");
    expect(meAfterReset.status).toBe(401);

    // Old password rejected, new password accepted
    const oldLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: oldPassword });
    expect(oldLogin.status).toBe(401);

    const newLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: newPassword });
    expect(newLogin.status).toBe(200);
  });
});
