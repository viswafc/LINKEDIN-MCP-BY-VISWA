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
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)(
  "LinkedIn OAuth & Multi-Tenant Isolation (Live PostgreSQL + Mocked Provider)",
  () => {
    let db: DatabaseClient;
    const testPrefix = `li-test-${Date.now()}`;
    const encryptionKey = randomBytes(32).toString("base64");

    const mockProvider: LinkedInProviderAdapter = {
      buildAuthorizationUrl(params) {
        const url = new URL("https://www.linkedin.com/oauth/v2/authorization");
        url.searchParams.set("state", params.state);
        url.searchParams.set("client_id", params.clientId);
        url.searchParams.set("redirect_uri", params.redirectUri);
        url.searchParams.set("scope", params.scopes.join(" "));
        return url.toString();
      },
      async exchangeAuthorizationCode() {
        return {
          access_token: "mock-linkedin-access-token-secret",
          expires_in: 5_184_000,
          scope: "openid profile email w_member_social",
        };
      },
      async fetchUserInfo() {
        return {
          sub: `person-${testPrefix}`,
          name: "Viswa Test Member",
          email: "member@example.com",
        };
      },
    };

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

    function makeApp(withLinkedInConfig = true) {
      const config = parseEnv({
        NODE_ENV: "test",
        TEST_DATABASE_URL: testDbUrl,
        SESSION_SECRET: randomBytes(32).toString("hex"),
        JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
        CREDENTIAL_ENCRYPTION_KEY: encryptionKey,
        MCP_ENABLED: "false",
        ...(withLinkedInConfig
          ? {
              LINKEDIN_CLIENT_ID: "mock-client-id",
              LINKEDIN_CLIENT_SECRET: "mock-client-secret",
            }
          : {}),
      });

      return createApp({
        config,
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider: mockProvider,
      });
    }

    it("reports CONFIGURATION_UNAVAILABLE when LinkedIn credentials are not configured", async () => {
      const { app } = makeApp(false);
      const agent = request.agent(app);
      const reg = await agent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-unconf@example.com`,
        password: "strong-password-1234",
        displayName: "Unconfigured User",
      });

      const connectRes = await agent
        .post("/api/v1/linkedin/connect")
        .set("x-csrf-token", reg.body.csrfToken);
      expect(connectRes.status).toBe(503);
      expect(connectRes.body.error.code).toBe("CONFIGURATION_UNAVAILABLE");
    });

    it("completes OAuth, encrypts credentials, blocks state replay & cross-tenant access, and disconnects cleanly", async () => {
      const { app } = makeApp(true);
      const agentA = request.agent(app);
      const agentB = request.agent(app);

      const regA = await agentA.post("/api/v1/auth/register").send({
        email: `${testPrefix}-userA@example.com`,
        password: "strong-password-1234",
        displayName: "User A",
      });
      const csrfA = regA.body.csrfToken as string;

      const regB = await agentB.post("/api/v1/auth/register").send({
        email: `${testPrefix}-userB@example.com`,
        password: "strong-password-1234",
        displayName: "User B",
      });
      const csrfB = regB.body.csrfToken as string;

      // User A initiates OAuth
      const connectA = await agentA.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfA);
      expect(connectA.status).toBe(200);
      const authUrl = new URL(connectA.body.authorizeUrl as string);
      const stateA = authUrl.searchParams.get("state")!;
      expect(stateA).toBeTruthy();

      // User B cannot hijack User A's OAuth state
      const hijackRes = await agentB
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateA, code: "mock-code" });
      expect(hijackRes.status).toBe(403);

      // User A completes callback
      const cbRes = await agentA
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateA, code: "mock-code" });
      expect(cbRes.status).toBe(200);
      const accountId = cbRes.body.account.id as string;
      expect(cbRes.body.account.status).toBe("CONNECTED");
      expect(JSON.stringify(cbRes.body)).not.toContain("mock-linkedin-access-token-secret");

      // Replayed state is rejected
      const replayRes = await agentA
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateA, code: "mock-code" });
      expect(replayRes.status).toBe(400);

      // Encrypted credential stored in DB (no plaintext)
      const cred = await db.prisma!.encryptedCredential.findUniqueOrThrow({
        where: { linkedAccountId: accountId },
      });
      expect(Buffer.from(cred.accessTokenCiphertext).toString("utf8")).not.toContain(
        "mock-linkedin-access-token-secret",
      );

      // User B cannot connect the same LinkedIn sub (silent reassignment blocked)
      const connectB = await agentB.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfB);
      const stateB = new URL(connectB.body.authorizeUrl as string).searchParams.get("state")!;
      const conflictRes = await agentB
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: stateB, code: "mock-code" });
      expect(conflictRes.status).toBe(409);

      // Multi-tenant isolation: User B cannot view, check permissions, or disconnect User A's account
      expect((await agentB.get(`/api/v1/linkedin/accounts/${accountId}`)).status).toBe(404);
      expect((await agentB.get(`/api/v1/linkedin/accounts/${accountId}/permissions`)).status).toBe(
        404,
      );
      expect(
        (await agentB.delete(`/api/v1/linkedin/accounts/${accountId}`).set("x-csrf-token", csrfB))
          .status,
      ).toBe(404);

      // User A checks permissions & disconnects
      const permRes = await agentA.get(`/api/v1/linkedin/accounts/${accountId}/permissions`);
      expect(permRes.status).toBe(200);
      expect(permRes.body.permissions.capabilities).toMatchObject({
        canResolveIdentity: true,
        canPublishPersonalText: true,
        canPublishOrganization: false,
        canReadAnalytics: false,
      });

      const disconnectRes = await agentA
        .delete(`/api/v1/linkedin/accounts/${accountId}`)
        .set("x-csrf-token", csrfA);
      expect(disconnectRes.status).toBe(200);
      expect(disconnectRes.body.status).toBe("DISCONNECTED");

      const credAfter = await db.prisma!.encryptedCredential.findUnique({
        where: { linkedAccountId: accountId },
      });
      expect(credAfter).toBeNull();
    });

    it("enforces atomic single-use OAuth state under concurrency, provider errors, and expiry status", async () => {
      const config = parseEnv({
        NODE_ENV: "test",
        TEST_DATABASE_URL: testDbUrl,
        SESSION_SECRET: randomBytes(32).toString("hex"),
        JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
        CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
        LINKEDIN_CLIENT_ID: "mock-client-id",
        LINKEDIN_CLIENT_SECRET: "mock-client-secret",
        MCP_ENABLED: "false",
      });
      const concProvider: LinkedInProviderAdapter = {
        ...mockProvider,
        async exchangeAuthorizationCode() {
          return {
            access_token: "conc-access-token",
            expires_in: 3600,
          };
        },
        async fetchUserInfo() {
          return {
            sub: `sub-${testPrefix}-conc`,
          };
        },
      };
      const { app } = createApp({
        config,
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider: concProvider,
      });

      const agent = request.agent(app);
      const reg = await agent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-conc@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Concurrency User",
      });
      const csrf = reg.body.csrfToken as string;

      // Missing state & provider error paths
      expect((await agent.get("/api/v1/linkedin/oauth/callback")).status).toBe(400);

      const errConnect = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
      const errState = new URL(errConnect.body.authorizeUrl as string).searchParams.get("state")!;
      expect(
        (
          await agent
            .get("/api/v1/linkedin/oauth/callback")
            .query({ state: errState, error: "access_denied" })
        ).status,
      ).toBe(400);

      // Missing code path
      const noCodeConnect = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
      const noCodeState = new URL(noCodeConnect.body.authorizeUrl as string).searchParams.get(
        "state",
      )!;
      expect(
        (await agent.get("/api/v1/linkedin/oauth/callback").query({ state: noCodeState })).status,
      ).toBe(400);

      // Concurrent callbacks with the same state: exactly one succeeds (200), one fails (400)
      const concConnect = await agent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
      const concState = new URL(concConnect.body.authorizeUrl as string).searchParams.get("state")!;
      const [cb1, cb2] = await Promise.all([
        agent.get("/api/v1/linkedin/oauth/callback").query({ state: concState, code: "code-1" }),
        agent.get("/api/v1/linkedin/oauth/callback").query({ state: concState, code: "code-1" }),
      ]);
      const statuses = [cb1.status, cb2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 400]);

      // List accounts & verify expired token flips status to REAUTHORIZATION_REQUIRED
      const listRes = await agent.get("/api/v1/linkedin/accounts");
      expect(listRes.status).toBe(200);
      expect(listRes.body.accounts).toHaveLength(1);
      const acctId = listRes.body.accounts[0].id as string;

      await db.prisma!.linkedAccount.update({
        where: { id: acctId },
        data: { tokenExpiresAt: new Date(Date.now() - 60_000) },
      });

      const getRes = await agent.get(`/api/v1/linkedin/accounts/${acctId}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.account.status).toBe("REAUTHORIZATION_REQUIRED");

      const permRes = await agent.get(`/api/v1/linkedin/accounts/${acctId}/permissions`);
      expect(permRes.status).toBe(200);
      expect(permRes.body.permissions.reauthorizationRequired).toBe(true);
      expect(permRes.body.permissions.capabilities.canPublishPersonalText).toBe(false);

      // Reauthorize endpoint returns new authorizeUrl for owner
      const reauthRes = await agent
        .post(`/api/v1/linkedin/accounts/${acctId}/reauthorize`)
        .set("x-csrf-token", csrf);
      expect(reauthRes.status).toBe(200);
      expect(reauthRes.body.authorizeUrl).toContain(
        "https://www.linkedin.com/oauth/v2/authorization",
      );

      // Browser Accept: text/html callback redirects back to frontend Account page
      const htmlState = new URL(reauthRes.body.authorizeUrl as string).searchParams.get("state")!;
      const htmlCb = await agent
        .get("/api/v1/linkedin/oauth/callback")
        .set("Accept", "text/html")
        .query({ state: htmlState, code: "code-html" });
      expect(htmlCb.status).toBe(302);
      expect(htmlCb.headers["location"]).toContain("linkedin=connected");
    });
  },
);
