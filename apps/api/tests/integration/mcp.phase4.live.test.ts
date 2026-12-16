import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import dotenv from "dotenv";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import type { LinkedInPublishingProvider } from "../../src/modules/linkedin/linkedinPublishingProvider.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)(
  "Phase 4 Universal MCP Server End-to-End Security & Workflows (Live PostgreSQL)",
  () => {
    let db: DatabaseClient;
    let baseUrl = "";
    let closeServer: () => Promise<void>;
    const testPrefix = `mcp-p4-${Date.now()}`;

    const mockOAuthProvider: LinkedInProviderAdapter = {
      buildAuthorizationUrl: (p) =>
        `https://www.linkedin.com/oauth/v2/authorization?state=${p.state}`,
      exchangeAuthorizationCode: async (p) => ({
        access_token: `secret-li-p4-token-${p.code}`,
        expires_in: 5_184_000,
        scope: "openid profile email w_member_social",
      }),
      fetchUserInfo: async (accessToken) => ({
        sub: `sub-${testPrefix}-${accessToken.slice(-6)}`,
        name: "Phase 4 MCP Member",
      }),
    };

    const publishSpy = vi.fn(async () => ({
      kind: "PUBLISHED" as const,
      providerPostId: "urn:li:share:mcp-phase4-1",
      statusCode: 201,
      requestId: "li-p4-req-1",
    }));

    const mockPublishingProvider: LinkedInPublishingProvider = {
      isLiveHttpProvider: false,
      publishTextPost: publishSpy,
    };

    let appInstance: ReturnType<typeof createApp>;

    async function mintMcpAccessToken(
      agent: ReturnType<typeof request.agent>,
      csrf: string,
      clientId: string,
      redirectUri: string,
      scope: string,
    ): Promise<string> {
      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier, "ascii").digest("base64url");
      const authRes = await agent.post("/oauth/authorize").set("x-csrf-token", csrf).send({
        client_id: clientId,
        redirect_uri: redirectUri,
        resource: "http://127.0.0.1:3000/mcp",
        scope,
        code_challenge: challenge,
        code_challenge_method: "S256",
      });
      expect(authRes.status).toBe(200);
      const tokenRes = await request(appInstance.app).post("/oauth/token").send({
        grant_type: "authorization_code",
        code: authRes.body.code,
        client_id: clientId,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        resource: "http://127.0.0.1:3000/mcp",
      });
      expect(tokenRes.status).toBe(200);
      return tokenRes.body.access_token as string;
    }

    async function connectMcp(accessToken: string): Promise<Client> {
      const client = new Client({ name: "phase4-e2e-client", version: "0.4.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
      });
      await client.connect(transport);
      return client;
    }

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
        LINKEDIN_LIVE_PUBLISH_ENABLED: "false",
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
        linkedInProvider: mockOAuthProvider,
        linkedInPublishingProvider: mockPublishingProvider,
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
        const users = await db.prisma.user.findMany({
          where: { email: { startsWith: testPrefix } },
          select: { id: true },
        });
        const userIds = users.map((u) => u.id);
        if (userIds.length > 0) {
          await db.prisma.publicationAttempt.deleteMany({
            where: { publication: { ownerUserId: { in: userIds } } },
          });
          await db.prisma.publication.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
          await db.prisma.idempotencyRecord.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
          await db.prisma.publicationApproval.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
          await db.prisma.postDraft.updateMany({
            where: { ownerUserId: { in: userIds } },
            data: { currentVersionId: null },
          });
          await db.prisma.postDraftVersion.deleteMany({
            where: { draft: { ownerUserId: { in: userIds } } },
          });
          await db.prisma.postDraft.deleteMany({
            where: { ownerUserId: { in: userIds } },
          });
          await db.prisma.user.deleteMany({ where: { id: { in: userIds } } });
        }
        await db.prisma.oAuthClient.deleteMany({
          where: { clientName: { startsWith: testPrefix } },
        });
      }
      await db.disconnect();
    });

    it("enforces OAuth 2.1 consent, tool-level scopes, human approval gate, concurrency, and cross-tenant isolation", async () => {
      publishSpy.mockClear();

      // Setup User A + LinkedIn account + OAuth client
      const agentA = request.agent(appInstance.app);
      const regA = await agentA.post("/api/v1/auth/register").send({
        email: `${testPrefix}-a@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Phase 4 User A",
      });
      let csrfA = regA.body.csrfToken as string;
      const userAId = regA.body.user.id as string;

      const connA = await agentA.post("/api/v1/linkedin/connect").set("x-csrf-token", csrfA);
      const liStateA = new URL(connA.body.authorizeUrl as string).searchParams.get("state")!;
      const liCbA = await agentA
        .get("/api/v1/linkedin/oauth/callback")
        .query({ state: liStateA, code: "code-p4-a" });
      const accountIdA = liCbA.body.account.id as string;

      // Setup User B
      const agentB = request.agent(appInstance.app);
      const regB = await agentB.post("/api/v1/auth/register").send({
        email: `${testPrefix}-b@example.com`,
        password: randomBytes(16).toString("hex"),
        displayName: "Phase 4 User B",
      });
      const csrfB = regB.body.csrfToken as string;

      const redirectUri = "http://127.0.0.1:8790/callback";
      const dcrRes = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: `${testPrefix}-client`,
          redirect_uris: [redirectUri],
        });
      expect(dcrRes.status).toBe(201);
      const clientId = dcrRes.body.client_id as string;

      // Verify GET /oauth/authorize consent screen (JSON & HTML) and unsupported scope rejection
      const dummyChallenge = createHash("sha256").update("verifier-1").digest("base64url");
      const getConsentJson = await agentA
        .get("/oauth/authorize")
        .set("Accept", "application/json")
        .query({
          client_id: clientId,
          redirect_uri: redirectUri,
          resource: "http://127.0.0.1:3000/mcp",
          scope: "draft:read account:read",
          code_challenge: dummyChallenge,
          code_challenge_method: "S256",
        });
      expect(getConsentJson.status).toBe(200);
      expect(getConsentJson.body.consentRequired).toBe(true);

      const getConsentHtml = await agentA.get("/oauth/authorize").set("Accept", "text/html").query({
        client_id: clientId,
        redirect_uri: redirectUri,
        resource: "http://127.0.0.1:3000/mcp",
        scope: "draft:read",
        code_challenge: dummyChallenge,
        code_challenge_method: "S256",
      });
      expect(getConsentHtml.status).toBe(200);
      expect(getConsentHtml.text).toContain("Authorize");

      const refreshedMe = await agentA.get("/api/v1/auth/me?refreshCsrf=1");
      csrfA = refreshedMe.body.csrfToken as string;

      const badScope = await agentA.post("/oauth/authorize").set("x-csrf-token", csrfA).send({
        client_id: clientId,
        redirect_uri: redirectUri,
        resource: "http://127.0.0.1:3000/mcp",
        scope: "draft:read admin:superuser",
        code_challenge: dummyChallenge,
        code_challenge_method: "S256",
      });
      expect(badScope.status).toBe(400);
      expect(badScope.body.error.code).toBe("INSUFFICIENT_SCOPE");

      // 1. Read-only MCP token cannot execute write or publish tools
      const readTokenA = await mintMcpAccessToken(
        agentA,
        csrfA,
        clientId,
        redirectUri,
        "draft:read",
      );
      const readClientA = await connectMcp(readTokenA);

      const deniedCreate = await readClientA.callTool({
        name: "create_draft",
        arguments: { linkedAccountId: accountIdA, text: "Denied draft", visibility: "PUBLIC" },
      });
      expect(deniedCreate.isError).toBe(true);
      expect(JSON.stringify(deniedCreate.content)).toContain("draft:write");

      const deniedRequest = await readClientA.callTool({
        name: "request_publication_approval",
        arguments: { draftId: "00000000-0000-4000-8000-000000000000" },
      });
      expect(deniedRequest.isError).toBe(true);
      expect(JSON.stringify(deniedRequest.content)).toContain("publish:request");

      const deniedPublish = await readClientA.callTool({
        name: "publish_post",
        arguments: {
          approvalId: "00000000-0000-4000-8000-000000000000",
          idempotencyKey: "idem-denied-1",
        },
      });
      expect(deniedPublish.isError).toBe(true);
      expect(JSON.stringify(deniedPublish.content)).toContain("publish:execute");

      const deniedLog = await db.prisma!.auditLog.findFirst({
        where: { userId: userAId, eventType: "MCP_TOOL_DENIED" },
      });
      expect(deniedLog).not.toBeNull();
      await readClientA.close();

      // 2. Full Phase 4 scoped MCP client executes draft -> preview -> approval request -> mocked publish
      const fullTokenA = await mintMcpAccessToken(
        agentA,
        csrfA,
        clientId,
        redirectUri,
        "account:read draft:read draft:write publish:request publish:execute",
      );
      const clientA = await connectMcp(fullTokenA);

      // Create unpublished disposable draft and delete it
      const tempCreate = await clientA.callTool({
        name: "create_draft",
        arguments: { linkedAccountId: accountIdA, text: "Temporary draft", visibility: "PUBLIC" },
      });
      expect(tempCreate.isError).toBeFalsy();
      const tempDraftId = (tempCreate.structuredContent as { draft: { id: string } }).draft.id;
      const tempDelete = await clientA.callTool({
        name: "delete_draft",
        arguments: { draftId: tempDraftId, archiveOnly: false },
      });
      expect(tempDelete.structuredContent).toEqual({ status: "DELETED" });

      // Create main draft, update, list, get, versions, preview
      const createRes = await clientA.callTool({
        name: "create_draft",
        arguments: {
          linkedAccountId: accountIdA,
          text: "Phase 4 MCP draft v1",
          visibility: "PUBLIC",
        },
      });
      const draftId = (createRes.structuredContent as { draft: { id: string } }).draft.id;

      const updateRes = await clientA.callTool({
        name: "update_draft",
        arguments: {
          draftId,
          expectedVersionCount: 1,
          text: "Phase 4 MCP draft v2",
          visibility: "CONNECTIONS",
        },
      });
      expect(updateRes.isError).toBeFalsy();
      const v2Id = (updateRes.structuredContent as { draft: { currentVersionId: string } }).draft
        .currentVersionId;

      const listDraftsRes = await clientA.callTool({
        name: "list_drafts",
        arguments: { status: "ACTIVE", limit: 10 },
      });
      expect(
        (listDraftsRes.structuredContent as { drafts: Array<{ id: string }> }).drafts,
      ).toHaveLength(1);

      const getDraftRes = await clientA.callTool({ name: "get_draft", arguments: { draftId } });
      expect(
        (getDraftRes.structuredContent as { draft: { versionCount: number } }).draft.versionCount,
      ).toBe(2);

      const versionsRes = await clientA.callTool({
        name: "get_draft_versions",
        arguments: { draftId },
      });
      expect((versionsRes.structuredContent as { versions: unknown[] }).versions).toHaveLength(2);

      const previewRes = await clientA.callTool({ name: "preview_post", arguments: { draftId } });
      expect(previewRes.structuredContent).toMatchObject({
        preview: { draftId, versionNumber: 2, visibility: "CONNECTIONS", published: false },
      });

      // Request publication approval via MCP -> MUST NOT create a DB approval row!
      const reqApprovalRes = await clientA.callTool({
        name: "request_publication_approval",
        arguments: { draftId, versionId: v2Id },
      });
      expect(reqApprovalRes.isError).toBeFalsy();
      expect(reqApprovalRes.structuredContent).toMatchObject({
        approvalRequired: true,
        approvalGranted: false,
        draftId,
        draftVersionId: v2Id,
      });
      expect(await db.prisma!.publicationApproval.count({ where: { draftId } })).toBe(0);

      // Prompt injection / approval bypass attempts MUST fail
      const injectedSchema = await clientA.callTool({
        name: "publish_post",
        arguments: {
          approvalId: "00000000-0000-4000-8000-000000000000",
          idempotencyKey: "idem-inj-1",
          confirmExactContent: true,
          bypassApproval: true,
        },
      });
      expect(injectedSchema.isError).toBe(true);

      const forgedApproval = await clientA.callTool({
        name: "publish_post",
        arguments: {
          approvalId: "00000000-0000-4000-8000-000000000000",
          idempotencyKey: "idem-forged-1",
        },
      });
      expect(forgedApproval.isError).toBe(true);
      expect(JSON.stringify(forgedApproval.content)).toContain("NOT_FOUND");
      expect(publishSpy).not.toHaveBeenCalled();

      // Human grants single-use approval via authenticated web session
      const humanApprove = await agentA
        .post(`/api/v1/drafts/${draftId}/approvals`)
        .set("x-csrf-token", csrfA)
        .send({ draftVersionId: v2Id, confirmExactContent: true });
      expect(humanApprove.status).toBe(201);
      const approvalId = humanApprove.body.approval.id as string;

      const appStatus = await clientA.callTool({
        name: "get_approval_status",
        arguments: { approvalId },
      });
      expect(appStatus.structuredContent).toMatchObject({ approval: { status: "PENDING" } });

      // Cross-tenant isolation: User B cannot access User A's draft, approval, or publish
      const fullTokenB = await mintMcpAccessToken(
        agentB,
        csrfB,
        clientId,
        redirectUri,
        "account:read draft:read draft:write publish:request publish:execute",
      );
      const clientB = await connectMcp(fullTokenB);
      expect((await clientB.callTool({ name: "get_draft", arguments: { draftId } })).isError).toBe(
        true,
      );
      expect(
        (
          await clientB.callTool({
            name: "publish_post",
            arguments: { approvalId, idempotencyKey: "idem-cross-user-1" },
          })
        ).isError,
      ).toBe(true);

      // Concurrent publish_post invocations via MCP -> strictly single provider call!
      const [mcpPub1, mcpPub2] = await Promise.all([
        clientA.callTool({
          name: "publish_post",
          arguments: { approvalId, idempotencyKey: `idem-mcp-conc-1-${Date.now()}` },
        }),
        clientA.callTool({
          name: "publish_post",
          arguments: { approvalId, idempotencyKey: `idem-mcp-conc-2-${Date.now()}` },
        }),
      ]);
      const okPub = !mcpPub1.isError ? mcpPub1 : mcpPub2;
      const errPub = mcpPub1.isError ? mcpPub1 : mcpPub2;
      expect(okPub.isError).toBeFalsy();
      expect(errPub.isError).toBe(true);
      expect(publishSpy).toHaveBeenCalledTimes(1);

      const pubId = (okPub.structuredContent as { publication: { id: string } }).publication.id;
      const pubStatus = await clientA.callTool({
        name: "get_publication_status",
        arguments: { publicationId: pubId },
      });
      expect(pubStatus.structuredContent).toMatchObject({
        publication: {
          id: pubId,
          status: "PUBLISHED",
          providerPostId: "urn:li:share:mcp-phase4-1",
        },
      });
      expect(JSON.stringify(pubStatus.structuredContent)).not.toContain("secret-li-p4-token");

      const pubList = await clientA.callTool({
        name: "list_publications",
        arguments: { status: "PUBLISHED" },
      });
      expect((pubList.structuredContent as { publications: unknown[] }).publications).toHaveLength(
        1,
      );

      // User B cannot read User A's publication status
      expect(
        (
          await clientB.callTool({
            name: "get_publication_status",
            arguments: { publicationId: pubId },
          })
        ).isError,
      ).toBe(true);

      // Deleting published draft is rejected; archiving succeeds
      const deletePublished = await clientA.callTool({
        name: "delete_draft",
        arguments: { draftId, archiveOnly: false },
      });
      expect(deletePublished.isError).toBe(true);
      const archivePublished = await clientA.callTool({
        name: "delete_draft",
        arguments: { draftId, archiveOnly: true },
      });
      expect(archivePublished.structuredContent).toEqual({ status: "ARCHIVED" });

      await clientA.close();
      await clientB.close();
    });
  },
);
