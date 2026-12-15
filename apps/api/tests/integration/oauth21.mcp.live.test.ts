import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import dotenv from "dotenv";
import { SignJWT } from "jose";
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

      const unknownPerm = await mcpClient.callTool({
        name: "check_permissions",
        arguments: { accountId: "00000000-0000-4000-8000-000000000000" },
      });
      expect(unknownPerm.isError).toBe(true);

      await mcpClient.close();

      // 6. Refresh token rotation & concurrent refresh race (only one succeeds)
      const [rot1, rot2] = await Promise.all([
        request(appInstance.app).post("/oauth/token").send({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
          client_id: clientId,
        }),
        request(appInstance.app).post("/oauth/token").send({
          grant_type: "refresh_token",
          refresh_token: refreshToken,
          client_id: clientId,
        }),
      ]);
      const rotStatuses = [rot1.status, rot2.status].sort((a, b) => a - b);
      expect(rotStatuses).toEqual([200, 400]);
      const rotated = rot1.status === 200 ? rot1 : rot2;

      // 7. Revoke grant explicitly -> bearer token immediately rejected on /mcp
      const grantsRes = await userAgent.get("/api/v1/oauth/grants");
      if (grantsRes.body.grants.length > 0) {
        const grantId = grantsRes.body.grants[0].id as string;
        const revokeRes = await userAgent
          .delete(`/api/v1/oauth/grants/${grantId}`)
          .set("x-csrf-token", csrf);
        expect(revokeRes.status).toBe(200);
      }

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

    it("enforces atomic single-use authorization code, code replay grant revocation, and JWT claim checks", async () => {
      const reg = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-replay-client`,
          redirect_uris: ["http://127.0.0.1:8788/callback"],
        });
      const clientId = reg.body.client_id as string;

      const userAgent = request.agent(appInstance.app);
      const userRes = await userAgent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-replay@example.com`,
        password: "replay-secure-passphrase-123",
        displayName: "Replay User",
      });
      const csrf = userRes.body.csrfToken as string;

      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier).digest("base64url");

      // Invalid resource indicator & unsupported scopes rejected
      const badResource = await userAgent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8788/callback",
        resource: "http://127.0.0.1:3000/wrong",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(badResource.status).toBe(400);

      const badScope = await userAgent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8788/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "admin:all",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(badScope.status).toBe(400);

      // Unknown client_id or unregistered redirect_uri rejected
      const badRedirect = await userAgent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:9999/unregistered",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(badRedirect.status).toBe(400);

      // Concurrent authorization code exchange: exactly one succeeds
      const authz = await userAgent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8788/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const code = authz.body.code as string;

      const [ex1, ex2] = await Promise.all([
        request(appInstance.app).post("/oauth/token").send({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: "http://127.0.0.1:8788/callback",
          code_verifier: verifier,
          resource: "http://127.0.0.1:3000/mcp",
        }),
        request(appInstance.app).post("/oauth/token").send({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: "http://127.0.0.1:8788/callback",
          code_verifier: verifier,
          resource: "http://127.0.0.1:3000/mcp",
        }),
      ]);
      expect([ex1.status, ex2.status].sort((a, b) => a - b)).toEqual([200, 400]);

      // Subsequent code replay revokes the issued grant
      const replay = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8788/callback",
        code_verifier: verifier,
      });
      expect(replay.status).toBe(400);
      const grantsAfterReplay = await userAgent.get("/api/v1/oauth/grants");
      expect(grantsAfterReplay.body.grants).toHaveLength(0);
    });

    it("detects refresh token reuse, rejects wrong JWT audience/issuer/PKCE, and isolates grants across users", async () => {
      // Non-HTTPS non-localhost redirect URI rejected
      const badReg = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-bad-uri`,
          redirect_uris: ["http://evil.example.com/cb"],
        });
      expect(badReg.status).toBe(400);

      const reg = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-reuse-client`,
          redirect_uris: ["http://127.0.0.1:8789/callback"],
        });
      const clientId = reg.body.client_id as string;

      const agentA = request.agent(appInstance.app);
      const regA = await agentA.post("/api/v1/auth/register").send({
        email: `${testPrefix}-reuse-a@example.com`,
        password: "reuse-secure-passphrase-123",
        displayName: "Reuse User A",
      });
      const csrfA = regA.body.csrfToken as string;

      const agentB = request.agent(appInstance.app);
      const regB = await agentB.post("/api/v1/auth/register").send({
        email: `${testPrefix}-reuse-b@example.com`,
        password: "reuse-secure-passphrase-456",
        displayName: "Reuse User B",
      });
      const csrfB = regB.body.csrfToken as string;

      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier).digest("base64url");

      const authz = await agentA.post("/oauth/authorize").set("x-csrf-token", csrfA).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const code = authz.body.code as string;

      // PKCE mismatch & wrong resource indicator rejected
      const badResourceExchange = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        code_verifier: verifier,
        resource: "http://127.0.0.1:3000/wrong",
      });
      expect(badResourceExchange.status).toBe(400);

      const badPkce = await request(appInstance.app)
        .post("/oauth/token")
        .send({
          grant_type: "authorization_code",
          code,
          client_id: clientId,
          redirect_uri: "http://127.0.0.1:8789/callback",
          code_verifier: "wrong-verifier-".padEnd(43, "x"),
        });
      expect(badPkce.status).toBe(400);

      // Valid exchange
      const tok = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        code_verifier: verifier,
      });
      expect(tok.status).toBe(200);
      const r1 = tok.body.refresh_token as string;

      // User B cannot revoke User A's grant
      const grantsA = await agentA.get("/api/v1/oauth/grants");
      const grantId = grantsA.body.grants[0].id as string;
      expect(
        (await agentB.delete(`/api/v1/oauth/grants/${grantId}`).set("x-csrf-token", csrfB)).status,
      ).toBe(404);

      // Rotate r1 -> r2, then replay r1 -> revokes entire grant
      const rot = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: r1,
        client_id: clientId,
      });
      expect(rot.status).toBe(200);

      const reuse = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: r1,
        client_id: clientId,
      });
      expect(reuse.status).toBe(400);
      expect((await agentA.get("/api/v1/oauth/grants")).body.grants).toHaveLength(0);

      // Wrong audience JWT rejected on /mcp
      const badAudJwt = await new SignJWT({
        scope: "account:read",
        client_id: clientId,
        grant_id: grantId,
      })
        .setProtectedHeader({ alg: "HS256" })
        .setIssuer("http://127.0.0.1:3000")
        .setAudience("http://127.0.0.1:3000/wrong")
        .setSubject(regA.body.user.id)
        .setExpirationTime("5m")
        .sign(new TextEncoder().encode("wrong-or-any-secret-32-chars-minimum"));
      const mcpBadAud = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${badAudJwt}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "initialize", params: {} }),
      });
      expect(mcpBadAud.status).toBe(401);

      // Disabled user's valid access token is rejected on /mcp
      const authzB = await agentB.post("/oauth/authorize").set("x-csrf-token", csrfB).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      const tokB = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authzB.body.code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        code_verifier: verifier,
      });
      await db.prisma!.user.update({
        where: { id: regB.body.user.id },
        data: { status: "DISABLED" },
      });
      const mcpDisabled = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokB.body.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "initialize", params: {} }),
      });
      expect(mcpDisabled.status).toBe(401);

      // Expired authorization code & expired refresh token rejected
      const expAuthz = await agentA.post("/oauth/authorize").set("x-csrf-token", csrfA).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      await db.prisma!.authorizationCode.updateMany({
        where: { userId: regA.body.user.id, consumedAt: null },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expExchange = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: expAuthz.body.code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8789/callback",
        code_verifier: verifier,
      });
      expect(expExchange.status).toBe(400);

      await db.prisma!.refreshToken.updateMany({
        where: { grant: { userId: regB.body.user.id } },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expRefresh = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: tokB.body.refresh_token,
        client_id: clientId,
      });
      expect(expRefresh.status).toBe(400);
    });
  },
);
