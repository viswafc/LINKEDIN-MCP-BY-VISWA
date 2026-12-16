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
        CREDENTIAL_ENCRYPTION_KEY:
          process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64"),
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

    it("enforces asymmetric RS256 JWKS discovery, key rotation, RFC 7009 revocation, and strict redirect validation", async () => {
      const asMeta = await request(appInstance.app).get("/.well-known/oauth-authorization-server");
      expect(asMeta.status).toBe(200);
      expect(asMeta.body.jwks_uri).toBe("http://127.0.0.1:3000/.well-known/jwks.json");
      expect(asMeta.body.revocation_endpoint).toBe("http://127.0.0.1:3000/oauth/revoke");

      const jwksRes = await request(appInstance.app).get("/.well-known/jwks.json");
      expect(jwksRes.status).toBe(200);
      expect(Array.isArray(jwksRes.body.keys)).toBe(true);
      expect(jwksRes.body.keys.length).toBeGreaterThanOrEqual(1);
      for (const jwk of jwksRes.body.keys as Record<string, unknown>[]) {
        expect(jwk["alg"]).toBe("RS256");
        expect(jwk["use"]).toBe("sig");
        expect(typeof jwk["kid"]).toBe("string");
        expect(jwk["d"]).toBeUndefined();
        expect(jwk["p"]).toBeUndefined();
        expect(jwk["q"]).toBeUndefined();
      }

      // Malicious redirect URIs rejected
      for (const badUri of [
        "not-a-url",
        "http://evil.example.com/cb",
        "https://app.example.com/cb#fragment",
        "https://user:pass@app.example.com/cb",
      ]) {
        const badDcr = await request(appInstance.app)
          .post("/oauth/register")
          .send({
            client_name: `${testPrefix}-bad-uri`,
            redirect_uris: [badUri],
          });
        expect(badDcr.status).toBe(400);
      }

      // Register valid client and authorize
      const dcr = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-jwks-client`,
          redirect_uris: ["http://127.0.0.1:8790/callback"],
        });
      expect(dcr.status).toBe(201);
      const clientId = dcr.body.client_id as string;

      const agent = request.agent(appInstance.app);
      const reg = await agent.post("/api/v1/auth/register").send({
        email: `${testPrefix}-jwks@example.com`,
        password: "StrongPassword!1234",
        displayName: "JWKS User",
      });
      expect(reg.status).toBe(201);
      const csrf = reg.body.csrfToken as string;

      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier).digest("base64url");

      const authz = await agent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8790/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(authz.status).toBe(200);

      const tok1 = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authz.body.code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8790/callback",
        code_verifier: verifier,
      });
      expect(tok1.status).toBe(200);
      const access1 = tok1.body.access_token as string;
      const header1 = JSON.parse(Buffer.from(access1.split(".")[0]!, "base64url").toString("utf8"));
      expect(header1.alg).toBe("RS256");
      expect(typeof header1.kid).toBe("string");

      // Legacy HS256 JWT is rejected by asymmetric verifier
      const legacyHs256 = await new SignJWT({
        scope: "account:read",
        client_id: clientId,
        grant_id: randomBytes(16).toString("hex"),
      })
        .setProtectedHeader({ alg: "HS256", typ: "JWT" })
        .setIssuer("http://127.0.0.1:3000")
        .setAudience("http://127.0.0.1:3000/mcp")
        .setSubject(reg.body.user.id)
        .setExpirationTime("5m")
        .sign(new TextEncoder().encode("a".repeat(64)));
      const mcpHs256 = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${legacyHs256}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 20, method: "initialize", params: {} }),
      });
      expect(mcpHs256.status).toBe(401);

      // Mismatched resource on refresh_token is rejected
      const badResourceRefresh = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: tok1.body.refresh_token,
        client_id: clientId,
        resource: "https://other.example.com/mcp",
      });
      expect(badResourceRefresh.status).toBe(400);

      // Rotate signing key -> old token still verifies (VERIFY_ONLY), new token uses new kid
      const rotatedKey = await appInstance.oauth21Service.rotateSigningKey();
      expect(rotatedKey.kid).not.toBe(header1.kid);

      const mcpOldKey = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${access1}`,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 21,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "jwks-test", version: "1.0.0" },
          },
        }),
      });
      expect(mcpOldKey.status).toBe(200);

      const tok2 = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: tok1.body.refresh_token,
        client_id: clientId,
      });
      expect(tok2.status).toBe(200);
      const access2 = tok2.body.access_token as string;
      const header2 = JSON.parse(Buffer.from(access2.split(".")[0]!, "base64url").toString("utf8"));
      expect(header2.kid).toBe(rotatedKey.kid);

      // Retire the old kid specifically -> access1 fails (401), access2 succeeds (200)
      await appInstance.oauth21Service.rotateSigningKey({ retireKids: [header1.kid] });
      const mcpRetiredKey = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${access1}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 22, method: "initialize", params: {} }),
      });
      expect(mcpRetiredKey.status).toBe(401);

      // RFC 7009 revocation via access_token revokes grant & blocks /mcp
      const revokeRes = await request(appInstance.app).post("/oauth/revoke").send({
        token: access2,
        client_id: clientId,
        token_type_hint: "access_token",
      });
      expect(revokeRes.status).toBe(200);

      const mcpRevoked = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${access2}`,
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 23, method: "initialize", params: {} }),
      });
      expect(mcpRevoked.status).toBe(401);

      // Idempotent RFC 7009 revocation for unknown token
      const revokeUnknown = await request(appInstance.app).post("/oauth/revoke").send({
        token: "non-existent-token",
        client_id: clientId,
      });
      expect(revokeUnknown.status).toBe(200);

      // RFC 7009 revocation via refresh_token on a fresh grant
      const authzRevokeRefresh = await agent
        .post("/oauth/authorize")
        .set("x-csrf-token", csrf)
        .send({
          client_id: clientId,
          redirect_uri: "http://127.0.0.1:8790/callback",
          resource: "http://127.0.0.1:3000/mcp",
          scope: "account:read",
          code_challenge: challenge,
          code_challenge_method: "S256",
        });
      const tokRevokeRefresh = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authzRevokeRefresh.body.code,
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8790/callback",
        code_verifier: verifier,
      });
      expect(tokRevokeRefresh.status).toBe(200);

      const revokeRefreshRes = await request(appInstance.app).post("/oauth/revoke").send({
        token: tokRevokeRefresh.body.refresh_token,
        client_id: clientId,
        token_type_hint: "refresh_token",
      });
      expect(revokeRefreshRes.status).toBe(200);

      const refreshAfterRevoke = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "refresh_token",
        refresh_token: tokRevokeRefresh.body.refresh_token,
        client_id: clientId,
      });
      expect(refreshAfterRevoke.status).toBe(400);

      // Browser HTML consent flow (unauthenticated redirect -> authenticated HTML form -> 302 callback)
      const consentQuery = new URLSearchParams({
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8790/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "browser-state-1",
      }).toString();

      const unauthJson = await request(appInstance.app)
        .get(`/oauth/authorize?${consentQuery}`)
        .set("Accept", "application/json");
      expect(unauthJson.status).toBe(401);

      const unauthHtml = await request(appInstance.app)
        .get(`/oauth/authorize?${consentQuery}`)
        .set("Accept", "text/html");
      expect(unauthHtml.status).toBe(302);
      expect(unauthHtml.headers["location"]).toContain("/auth?returnTo=");

      const consentHtml = await agent
        .get(`/oauth/authorize?${consentQuery}`)
        .set("Accept", "text/html");
      expect(consentHtml.status).toBe(200);
      expect(consentHtml.text).toContain('<form method="POST" action="/oauth/authorize">');
      const csrfMatch = consentHtml.text.match(/name="_csrf" value="([^"]+)"/);
      expect(csrfMatch?.[1]).toBeTruthy();

      const missingCsrfForm = await agent
        .post("/oauth/authorize")
        .type("form")
        .send({ client_id: clientId });
      expect(missingCsrfForm.status).toBe(403);

      const badCsrfForm = await agent
        .post("/oauth/authorize")
        .type("form")
        .send({ _csrf: "wrong-csrf-token", client_id: clientId });
      expect(badCsrfForm.status).toBe(403);

      const formSubmit = await agent.post("/oauth/authorize").type("form").send({
        _csrf: csrfMatch![1],
        client_id: clientId,
        redirect_uri: "http://127.0.0.1:8790/callback",
        resource: "http://127.0.0.1:3000/mcp",
        scope: "account:read",
        code_challenge: challenge,
        code_challenge_method: "S256",
        state: "browser-state-1",
      });
      expect(formSubmit.status).toBe(302);
      expect(formSubmit.headers["location"]).toMatch(
        /^http:\/\/127\.0\.0\.1:8790\/callback\?code=.+&state=browser-state-1$/,
      );

      // Concurrent multi-instance JWKS cold-start race converges on one ACTIVE kid
      const { createOAuth21Service } = await import("../../src/modules/oauth21/oauth21.service.js");
      const { createCredentialVault } = await import("../../src/security/credentialVault.js");
      const { createAuditService } = await import("../../src/modules/audit/audit.service.js");
      const sharedCfg = parseEnv({
        NODE_ENV: "test",
        TEST_DATABASE_URL: testDbUrl,
        CREDENTIAL_ENCRYPTION_KEY:
          process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64"),
      });
      const sharedVault = createCredentialVault({
        keyBase64: sharedCfg.CREDENTIAL_ENCRYPTION_KEY,
        keyVersion: 1,
      });
      const sharedAudit = createAuditService(db.prisma);
      const svcA = createOAuth21Service({
        prisma: db.prisma,
        config: sharedCfg,
        vault: sharedVault,
        audit: sharedAudit,
      });
      const svcB = createOAuth21Service({
        prisma: db.prisma,
        config: sharedCfg,
        vault: sharedVault,
        audit: sharedAudit,
      });
      const [jwksA, jwksB] = await Promise.all([svcA.getJwks(), svcB.getJwks()]);
      expect(jwksA.keys.map((k) => k.kid)).toEqual(jwksB.keys.map((k) => k.kid));

      // CIMD metadata advertisement, SSRF rejection, and valid HTTPS CIMD resolution
      expect(asMeta.body.client_id_metadata_document_supported).toBe(true);

      const cimdClientId = `https://chatgpt.example.com/oauth/${testPrefix}/client.json`;
      const cimdSvc = createOAuth21Service({
        prisma: db.prisma,
        config: sharedCfg,
        vault: sharedVault,
        audit: sharedAudit,
        fetchImpl: async (url) => {
          if (String(url) === cimdClientId) {
            return new Response(
              JSON.stringify({
                client_id: cimdClientId,
                client_name: `${testPrefix}-cimd-client`,
                redirect_uris: ["https://chatgpt.example.com/connector/oauth/cb1"],
                token_endpoint_auth_method: "none",
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }
          return new Response("not found", { status: 404 });
        },
      });

      const resolvedCimd = await cimdSvc.validateAuthorizeRequest({
        clientId: cimdClientId,
        redirectUri: "https://chatgpt.example.com/connector/oauth/cb1",
        resource: "http://127.0.0.1:3000/mcp",
        scopes: ["account:read"],
        codeChallengeMethod: "S256",
      });
      expect(resolvedCimd.clientName).toBe(`${testPrefix}-cimd-client`);

      for (const ssrfClientId of [
        "https://127.0.0.1/client.json",
        "https://10.0.0.1/client.json",
        "https://172.16.0.1/client.json",
        "https://192.168.1.1/client.json",
        "https://169.254.169.254/latest/meta-data",
        "https://[::1]/client.json",
        "https://[fc00::1]/client.json",
        "https://metadata.google.internal/client.json",
      ]) {
        await expect(
          cimdSvc.validateAuthorizeRequest({
            clientId: ssrfClientId,
            redirectUri: "https://chatgpt.example.com/connector/oauth/cb1",
            resource: "http://127.0.0.1:3000/mcp",
            scopes: ["account:read"],
            codeChallengeMethod: "S256",
          }),
        ).rejects.toThrow(/public HTTPS endpoint/);
      }

      // CIMD upstream HTTP failure & client_id mismatch rejected
      const badFetchSvc = createOAuth21Service({
        prisma: db.prisma,
        config: sharedCfg,
        vault: sharedVault,
        audit: sharedAudit,
        fetchImpl: async () => new Response("err", { status: 502 }),
      });
      await expect(
        badFetchSvc.validateAuthorizeRequest({
          clientId: `https://chatgpt.example.com/oauth/${testPrefix}/fail.json`,
          redirectUri: "https://chatgpt.example.com/connector/oauth/cb1",
          resource: "http://127.0.0.1:3000/mcp",
          scopes: ["account:read"],
          codeChallengeMethod: "S256",
        }),
      ).rejects.toThrow(/Failed to fetch/);

      const mismatchSvc = createOAuth21Service({
        prisma: db.prisma,
        config: sharedCfg,
        vault: sharedVault,
        audit: sharedAudit,
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              client_id: "https://other.example.com/client.json",
              client_name: "Mismatch",
              redirect_uris: ["https://chatgpt.example.com/connector/oauth/cb1"],
            }),
            { status: 200 },
          ),
      });
      await expect(
        mismatchSvc.validateAuthorizeRequest({
          clientId: `https://chatgpt.example.com/oauth/${testPrefix}/mismatch.json`,
          redirectUri: "https://chatgpt.example.com/connector/oauth/cb1",
          resource: "http://127.0.0.1:3000/mcp",
          scopes: ["account:read"],
          codeChallengeMethod: "S256",
        }),
      ).rejects.toThrow(/mismatch/);
    });
  },
);
