import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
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
  "AI Client OAuth 2.1 & Authenticated MCP Security (Live PostgreSQL)",
  () => {
    let db: DatabaseClient;
    let baseUrl = "";
    let closeServer: () => Promise<void>;
    const testPrefix = `mcp-oauth-${Date.now()}`;

    const mockProvider: LinkedInProviderAdapter = {
      buildAuthorizationUrl(params) {
        return `https://www.linkedin.com/oauth/v2/authorization?state=${params.state}`;
      },
      async exchangeAuthorizationCode() {
        return {
          access_token: "secret-li-token-never-exposed-to-mcp",
          expires_in: 5_184_000,
          scope: "openid profile email w_member_social",
        };
      },
      async fetchUserInfo() {
        return { sub: `sub-${testPrefix}`, name: "OAuth MCP User" };
      },
    };

    let appInstance: ReturnType<typeof createApp>;

    beforeAll(async () => {
      db = createDatabaseClient(testDbUrl);
      const config = parseEnv({
        NODE_ENV: "test",
        TEST_DATABASE_URL: testDbUrl,
        SESSION_SECRET: randomBytes(32).toString("hex"),
        JWT_SIGNING_SECRET: randomBytes(32).toString("hex"),
        CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
        LINKEDIN_CLIENT_ID: "cid",
        LINKEDIN_CLIENT_SECRET: "csec",
        MCP_ENABLED: "true",
        MCP_REQUIRE_AUTH: "true",
        MCP_ALLOWED_HOSTS: "127.0.0.1,localhost",
        AUTH_ISSUER_URL: "http://127.0.0.1:3000",
        MCP_RESOURCE_URL: "http://127.0.0.1:3000/mcp",
      });

      appInstance = createApp({
        config,
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider: mockProvider,
      });

      const server = await new Promise<ReturnType<typeof appInstance.app.listen>>((resolve) => {
        const s = appInstance.app.listen(0, "127.0.0.1", () => resolve(s));
      });
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;

      closeServer = async () => {
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await appInstance.mcpRuntime.close();
      };
    });

    afterAll(async () => {
      if (closeServer) await closeServer();
      if (db.prisma) {
        await db.prisma.user.deleteMany({ where: { email: { startsWith: testPrefix } } });
        await db.prisma.oAuthClient.deleteMany({
          where: { clientName: { startsWith: testPrefix } },
        });
      }
      await db.disconnect();
    });

    it("enforces OAuth 2.1 PKCE, protected resource metadata, MCP bearer auth, and grant revocation", async () => {
      // 1. Metadata discovery endpoints
      const prm = await request(appInstance.app).get("/.well-known/oauth-protected-resource/mcp");
      expect(prm.status).toBe(200);
      expect(prm.body.resource).toBe("http://127.0.0.1:3000/mcp");

      const asMeta = await request(appInstance.app).get("/.well-known/oauth-authorization-server");
      expect(asMeta.status).toBe(200);
      expect(asMeta.body.code_challenge_methods_supported).toContain("S256");

      // 2. Unauthenticated MCP request returns 401 + WWW-Authenticate
      const unauthRes = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
      });
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.headers.get("www-authenticate")).toContain("Bearer");

      // 3. Register user & connect mocked LinkedIn account
      const userAgent = request.agent(appInstance.app);
      const reg = await userAgent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-user@example.com`,
        password: "strong-password-1234",
        displayName: "OAuth MCP User",
      });
      const csrf = reg.body.csrfToken as string;
      const conn = await userAgent.post("/api/v1/linkedin/connect").set("x-csrf-token", csrf);
      const liState = new URL(conn.body.authorizeUrl as string).searchParams.get("state")!;
      const liCb = await userAgent
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: liState, code: "code-1" });
      const accountId = liCb.body.account.id as string;

      // 4. Dynamic client registration + PKCE S256 authorization
      const dcrRes = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-claude`,
          redirect_uris: ["http://127.0.0.1:8787/callback"],
        });
      expect(dcrRes.status).toBe(201);
      const clientId = dcrRes.body.client_id as string;

      const codeVerifier = randomBytes(32).toString("base64url");
      const codeChallenge = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");

      const authCodeRes = await userAgent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8787/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      expect(authCodeRes.status).toBe(200);
      const authCode = authCodeRes.body.code as string;

      // Wrong PKCE verifier rejected
      const badPkce = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authCode,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8787/callback",
        code_verifier: "wrong-verifier-0000000000000000000000000000000000000000000",
      });
      expect(badPkce.status).toBe(400);

      // Valid PKCE exchange
      const tokenRes = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authCode,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8787/callback",
        code_verifier: codeVerifier,
        resource: "http://127.0.0.1:3000/mcp",
      });
      expect(tokenRes.status).toBe(200);
      const accessToken = tokenRes.body.access_token as string;
      const refreshToken = tokenRes.body.refresh_token as string;

      // 5. Authenticated MCP client calls get_account_info & check_permissions
      const mcpClient = new Client({ name: "oauth-test-client", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
      });
      await mcpClient.connect(transport);

      const acctRes = await mcpClient.callTool({ name: "get_account_info", arguments: {} });
      expect(acctRes.isError).toBeFalsy();
      expect(JSON.stringify(acctRes.structuredContent)).not.toContain(
        "secret-li-token-never-exposed-to-mcp",
      );
      expect(acctRes.structuredContent).toMatchObject({
        accounts: [{ id: accountId, status: "CONNECTED" }],
      });

      const permRes = await mcpClient.callTool({
        name: "check_permissions",
        arguments: { accountId },
      });
      expect(permRes.isError).toBeFalsy();
      expect(permRes.structuredContent).toMatchObject({
        accountId,
        capabilities: { canPublishPersonalText: true },
      });

      await mcpClient.close();

      // 6. Refresh token rotation & replay rejection
      const rotated = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
      });
      expect(rotated.status).toBe(200);

      const replayRefresh = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
      });
      expect(replayRefresh.status).toBe(400);

      // 7. Revoke grant -> bearer token immediately rejected on /mcp
      const grantsRes = await userAgent.get("/api/v1/oauth/grants");
      const grantId = grantsRes.body.grants[0].id as string;
      const revokeRes = await userAgent
        .delete(`/api/v1/oauth/grants/${grantId}`)
        .set("x-csrf-token", csrf);
      expect(revokeRes.status).toBe(200);

      const afterRevoke = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${rotated.body.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "initialize", params: {} }),
      });
      expect(afterRevoke.status).toBe(401);
    });
  },
);
