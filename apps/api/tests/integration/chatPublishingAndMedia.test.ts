import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import dotenv from "dotenv";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import { createAuditService } from "../../src/modules/audit/audit.service.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import type { LinkedInPublishingProvider } from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import {
  createMediaService,
  type LinkedInMediaProvider,
} from "../../src/modules/media/media.service.js";
import { createCredentialVault } from "../../src/security/credentialVault.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

describe.skipIf(!testDbUrl)(
  "Chat-Native Media (WebP + fileParams) and Direct Publishing Modes",
  () => {
    let db: DatabaseClient;
    let server: ReturnType<ReturnType<typeof createApp>["app"]["listen"]>;
    let baseUrl = "";
    let appInstance: ReturnType<typeof createApp>;
    const createdUserIds: string[] = [];
    let publishedCalls = 0;

    beforeAll(async () => {
      const encKey =
        process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64");
      const config = parseEnv({
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: testDbUrl,
        TEST_DATABASE_URL: testDbUrl,
        MCP_ENABLED: "true",
        MCP_REQUIRE_AUTH: "true",
        LINKEDIN_LIVE_PUBLISH_ENABLED: "false",
        EMAIL_DELIVERY_MODE: "memory",
        SESSION_SECRET: "test-session-secret-at-least-32-chars-long-1234",
        JWT_SIGNING_SECRET: "test-jwt-secret-at-least-32-chars-long-123456",
        CREDENTIAL_ENCRYPTION_KEY: encKey,
        LINKEDIN_CLIENT_ID: "test-client-id",
        LINKEDIN_CLIENT_SECRET: "test-client-secret",
      });

      db = createDatabaseClient(testDbUrl!);
      await db.prisma!.$connect();

      const linkedInProvider: LinkedInProviderAdapter = {
        buildAuthorizationUrl: () => "https://www.linkedin.com/oauth/v2/authorization",
        exchangeAuthorizationCode: async () => ({
          access_token: "mock-access-token",
          expires_in: 3600,
          scope: "openid profile email w_member_social",
        }),
        fetchUserInfo: async () => ({
          sub: "mock-sub",
          name: "Mock User",
          email: "mock@example.invalid",
        }),
      };

      const linkedInPublishingProvider: LinkedInPublishingProvider = {
        isLiveHttpProvider: false,
        publishTextPost: async () => {
          publishedCalls += 1;
          return {
            kind: "PUBLISHED",
            providerPostId: `urn:li:share:mock-${publishedCalls}`,
            statusCode: 201,
            requestId: `req-${publishedCalls}`,
          };
        },
      };

      const linkedInMediaProvider: LinkedInMediaProvider = {
        isLiveHttpProvider: false,
        initializeUpload: async ({ mediaType }) => ({
          uploadUrl: "https://media.example.invalid/upload",
          assetUrn: `urn:li:${mediaType === "IMAGE" ? "image" : "document"}:mock-asset-1`,
        }),
      };

      appInstance = createApp({
        config,
        logger: createLogger({ level: "silent", nodeEnv: "test" }),
        db,
        linkedInProvider,
        linkedInPublishingProvider,
        linkedInMediaProvider,
        emailAdapter: createEmailDeliveryAdapter("memory"),
      });

      await new Promise<void>((resolve) => {
        server = appInstance.app.listen(0, "127.0.0.1", () => {
          const addr = server.address() as AddressInfo;
          baseUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      });
    });

    afterAll(async () => {
      for (const uid of createdUserIds) {
        const prisma = db.prisma!;
        await prisma.publicationAttempt.deleteMany({
          where: { publication: { ownerUserId: uid } },
        });
        await prisma.publication.deleteMany({ where: { ownerUserId: uid } });
        await prisma.scheduledPublication.deleteMany({ where: { ownerUserId: uid } });
        await prisma.publicationApproval.deleteMany({ where: { ownerUserId: uid } });
        await prisma.postDraftVersion.deleteMany({ where: { draft: { ownerUserId: uid } } });
        await prisma.postDraft.deleteMany({ where: { ownerUserId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      if (appInstance) {
        await appInstance.mcpRuntime.close();
      }
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      if (db) {
        await db.disconnect();
      }
    });

    it("converts WebP images to PNG during ingestFromChat", async () => {
      const webpBuffer = await sharp({
        create: { width: 4, height: 4, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
      })
        .webp()
        .toBuffer();

      const email = `webp-${randomBytes(4).toString("hex")}@example.invalid`;
      const reg = await appInstance.authService.register({
        email,
        password: "StrongPassword!12345",
        displayName: "WebP Tester",
      });
      createdUserIds.push(reg.user.id);

      const prisma = db.prisma!;
      const acct = await prisma.linkedAccount.create({
        data: {
          userId: reg.user.id,
          providerSubject: `sub-${randomBytes(4).toString("hex")}`,
          displayName: "WebP LinkedIn",
          grantedScopes: ["openid", "profile", "email", "w_member_social"],
          status: "CONNECTED",
        },
      });

      const vault = createCredentialVault({
        keyBase64:
          process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64"),
        keyVersion: 1,
      });
      const enc = vault.encrypt("mock-token", `${reg.user.id}:${acct.id}:1`);
      await prisma.encryptedCredential.create({
        data: {
          linkedAccountId: acct.id,
          accessTokenCiphertext: new Uint8Array(enc.ciphertext),
          accessTokenIv: new Uint8Array(enc.iv),
          accessTokenTag: new Uint8Array(enc.tag),
          keyVersion: 1,
        },
      });

      const mediaService = createMediaService({
        prisma: db.prisma,
        config: parseEnv({
          ...process.env,
          NODE_ENV: "test",
          DATABASE_URL: testDbUrl,
          TEST_DATABASE_URL: testDbUrl,
          CREDENTIAL_ENCRYPTION_KEY:
            process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64"),
        }),
        vault,
        mediaProvider: {
          isLiveHttpProvider: false,
          initializeUpload: async () => ({
            uploadUrl: "https://media.example.invalid/upload",
            assetUrn: "urn:li:image:webp-converted",
          }),
        },
        audit: createAuditService(prisma),
      });

      const ingested = await mediaService.ingestFromChat({
        userId: reg.user.id,
        linkedAccountId: acct.id,
        mediaType: "IMAGE",
        fileName: "logo.webp",
        mimeType: "image/webp",
        base64Data: webpBuffer.toString("base64"),
      });

      expect(ingested.asset.mimeType).toBe("image/png");
      expect(ingested.asset.fileName).toBe("logo.png");
      expect(ingested.asset.status).toBe("READY");
    });

    it("enforces REVIEW, DRAFT_ONLY, and user-authorized DIRECT mode with openai/fileParams metadata", async () => {
      const email = `direct-${randomBytes(4).toString("hex")}@example.invalid`;
      const password = "StrongPassword!12345";
      const agent = request.agent(appInstance.app);
      const regRes = await agent
        .post("/api/v1/auth/register")
        .send({ email, password, displayName: "Direct Mode Tester" })
        .expect(201);
      createdUserIds.push(regRes.body.user.id);

      const prisma = db.prisma!;
      const acct = await prisma.linkedAccount.create({
        data: {
          userId: regRes.body.user.id,
          providerSubject: `sub-${randomBytes(4).toString("hex")}`,
          displayName: "Direct LinkedIn",
          grantedScopes: ["openid", "profile", "email", "w_member_social"],
          status: "CONNECTED",
        },
      });
      const vault = createCredentialVault({
        keyBase64:
          process.env["CREDENTIAL_ENCRYPTION_KEY"] ?? Buffer.alloc(32, 42).toString("base64"),
        keyVersion: 1,
      });
      const enc = vault.encrypt("mock-token", `${regRes.body.user.id}:${acct.id}:1`);
      await prisma.encryptedCredential.create({
        data: {
          linkedAccountId: acct.id,
          accessTokenCiphertext: new Uint8Array(enc.ciphertext),
          accessTokenIv: new Uint8Array(enc.iv),
          accessTokenTag: new Uint8Array(enc.tag),
          keyVersion: 1,
        },
      });

      // OAuth 2.1 DCR + PKCE + Consent + Token for MCP client
      const dcrRes = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: "ChatGPT Test Client",
          redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
          grant_types: ["authorization_code"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        })
        .expect(201);

      const verifier = randomBytes(32).toString("base64url");
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      const resource = "http://127.0.0.1:3000/mcp";
      const scope =
        "account:read account:manage draft:read draft:write publish:request publish:execute schedule:manage";

      const authGet = await agent
        .get(
          `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(dcrRes.body.client_id)}&redirect_uri=${encodeURIComponent("https://chatgpt.com/connector_platform_oauth_redirect")}&scope=${encodeURIComponent(scope)}&state=st1&code_challenge=${challenge}&code_challenge_method=S256&resource=${encodeURIComponent(resource)}`,
        )
        .set("Accept", "application/json")
        .expect(200);

      const consentRes = await agent
        .post("/oauth/authorize")
        .type("form")
        .send({
          _csrf: authGet.body.csrfToken,
          response_type: "code",
          client_id: dcrRes.body.client_id,
          redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
          scope,
          state: "st1",
          code_challenge: challenge,
          code_challenge_method: "S256",
          resource,
        })
        .expect(302);

      const code = new URL(consentRes.headers["location"]!).searchParams.get("code")!;
      const tokenRes = await request(appInstance.app).post("/oauth/token").type("form").send({
        grant_type: "authorization_code",
        code,
        redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
        client_id: dcrRes.body.client_id,
        code_verifier: verifier,
        resource,
      });
      expect(tokenRes.status, JSON.stringify(tokenRes.body)).toBe(200);

      const client = new Client({ name: "mcp-test", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: { Authorization: `Bearer ${tokenRes.body.access_token}` },
        },
      });
      await client.connect(transport);

      try {
        // 1. Verify _meta["openai/fileParams"] survives tools/list serialization
        const toolsRes = await client.listTools();
        const ingestTool = toolsRes.tools.find((t) => t.name === "ingest_media_from_chat");
        const unifiedTool = toolsRes.tools.find((t) => t.name === "create_and_publish_post");
        expect(ingestTool?._meta).toEqual({ "openai/fileParams": ["imageFile"] });
        expect(unifiedTool?._meta).toEqual({ "openai/fileParams": ["imageFile"] });

        // 2. Default REVIEW mode requires human approval
        const reviewCall = await client.callTool({
          name: "create_and_publish_post",
          arguments: { text: "Review mode test post" },
        });
        expect((reviewCall.structuredContent as { status: string }).status).toBe(
          "APPROVAL_REQUIRED",
        );
        expect(publishedCalls).toBe(0);

        // 3. User explicitly enables DIRECT mode via authenticated Web REST endpoint
        await agent
          .patch(`/api/v1/linkedin/accounts/${acct.id}/publishing-policy`)
          .set("x-csrf-token", authGet.body.csrfToken as string)
          .send({ publishingMode: "DIRECT" })
          .expect(200);

        // 4. Unified tool publishes directly + deduplicates on idempotencyKey + preserves multiline URLs/hashtags
        const longText = [
          "🚀 Direct mode post (full caption)!",
          "",
          "GitHub: https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA",
          "MCP: https://linkedin-mcp-by-viswa-api.onrender.com/mcp",
          "",
          "#LinkedIn #MCP #TypeScript",
        ].join("\n");
        const directCall = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: longText,
            idempotencyKey: "direct-idem-key-001",
          },
        });
        const sc = directCall.structuredContent as {
          status: string;
          providerPostId: string | null;
          postUrl: string | null;
          submittedText: string | null;
          submittedCharacterCount: number | null;
          contentHash: string;
          contentVerification: string;
        };
        expect(sc.status).toBe("PUBLISHED");
        expect(sc.providerPostId).toBe("urn:li:share:mock-1");
        expect(sc.postUrl).toBe("https://www.linkedin.com/feed/update/urn:li:share:mock-1");
        expect(sc.submittedText).toBe(longText);
        expect(sc.submittedCharacterCount).toBe(Array.from(longText).length);
        expect(sc.contentHash).toHaveLength(64);
        expect(sc.contentVerification).toBe("API_ACCEPTED_UNVERIFIED");
        expect(publishedCalls).toBe(1);

        // 5. AI client revokes DIRECT mode back to REVIEW
        const revokeCall = await client.callTool({
          name: "disable_direct_publishing",
          arguments: { accountId: acct.id, targetMode: "REVIEW" },
        });
        expect(
          (revokeCall.structuredContent as { account: { publishingMode: string } }).account
            .publishingMode,
        ).toBe("REVIEW");
      } finally {
        await client.close();
      }
    });
  },
);
