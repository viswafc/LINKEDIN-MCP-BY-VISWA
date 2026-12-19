import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import dotenv from "dotenv";
import path from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import { createDatabaseClient, type DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";
import { createEmailDeliveryAdapter } from "../../src/modules/auth/emailAdapter.js";
import type { LinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";
import type {
  LinkedInPostMediaAttachment,
  LinkedInPublishingProvider,
} from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import type { LinkedInMediaProvider } from "../../src/modules/media/media.service.js";
import { createCredentialVault } from "../../src/security/credentialVault.js";

dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });

const testDbUrl = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];

function buildMinimalPdfBase64(pageCount: number): string {
  const objects: string[] = [];
  const kidsRefs: string[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    const objId = 3 + i;
    kidsRefs.push(`${objId} 0 R`);
    objects.push(`${objId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 80 80] >>\nendobj\n`);
  }
  const catalog = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`;
  const pages = `2 0 obj\n<< /Type /Pages /Kids [${kidsRefs.join(" ")}] /Count ${pageCount} >>\nendobj\n`;
  const allObjs = [catalog, pages, ...objects];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of allObjs) {
    offsets.push(Buffer.byteLength(body, "utf8"));
    body += obj;
  }
  const xrefOffset = Buffer.byteLength(body, "utf8");
  body += `xref\n0 ${allObjs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    body += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${allObjs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body, "utf8").toString("base64");
}

const PNG_1X1_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe.skipIf(!testDbUrl)(
  "Multi-Image LinkedIn Publishing, PDF Conversion & Ordered Media Lifecycle",
  () => {
    let db: DatabaseClient;
    let server: ReturnType<ReturnType<typeof createApp>["app"]["listen"]>;
    let baseUrl = "";
    let appInstance: ReturnType<typeof createApp>;
    const createdUserIds: string[] = [];
    const capturedMediaLists: Array<LinkedInPostMediaAttachment[]> = [];
    let uploadCounter = 0;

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
        SESSION_SECRET: "s".repeat(32),
        JWT_SIGNING_SECRET: "j".repeat(32),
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
          name: "Multi Image User",
          email: "multi@example.invalid",
        }),
      };

      const linkedInPublishingProvider: LinkedInPublishingProvider = {
        isLiveHttpProvider: false,
        publishTextPost: async (_ctx, _intent, media) => {
          const list = Array.isArray(media) ? media : media ? [media] : [];
          capturedMediaLists.push(list);
          return {
            kind: "PUBLISHED",
            providerPostId: `urn:li:share:multi-${capturedMediaLists.length}`,
            statusCode: 201,
            requestId: `req-multi-${capturedMediaLists.length}`,
          };
        },
      };

      const linkedInMediaProvider: LinkedInMediaProvider = {
        isLiveHttpProvider: false,
        initializeUpload: async ({ mediaType }) => {
          uploadCounter += 1;
          return {
            uploadUrl: `https://media.example.invalid/upload/${uploadCounter}`,
            assetUrn: `urn:li:${mediaType === "IMAGE" ? "image" : "document"}:multi-${uploadCounter}`,
          };
        },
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
        await prisma.postDraft.deleteMany({ where: { ownerUserId: uid } });
        await prisma.mediaAsset.deleteMany({ where: { ownerUserId: uid } });
        await prisma.idempotencyRecord.deleteMany({ where: { ownerUserId: uid } });
        await prisma.linkedAccount.deleteMany({ where: { userId: uid } });
        await prisma.user.deleteMany({ where: { id: uid } });
      }
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await appInstance.mcpRuntime.close();
      await db.disconnect();
    });

    it("publishes 10 ordered images (including 2-page PDF conversion), supports reorder/remove/approval invalidation, and rolls back partial failures", async () => {
      const agent = request.agent(appInstance.app);
      const email = `multi-img-${randomBytes(6).toString("hex")}@example.com`;
      const password = "StrongMultiPassword!2026";
      const regRes = await agent
        .post("/api/v1/auth/register")
        .send({ email, password, displayName: "Multi Image Tester" })
        .expect(201);
      createdUserIds.push(regRes.body.user.id);

      const prisma = db.prisma!;
      const acct = await prisma.linkedAccount.create({
        data: {
          userId: regRes.body.user.id,
          providerSubject: `sub-${randomBytes(4).toString("hex")}`,
          displayName: "Multi LinkedIn",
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

      // Enable DIRECT mode via authenticated web session
      await agent
        .patch(`/api/v1/linkedin/accounts/${acct.id}/publishing-policy`)
        .set("x-csrf-token", regRes.body.csrfToken)
        .send({ publishingMode: "DIRECT" })
        .expect(200);

      // OAuth 2.1 DCR + PKCE + Token
      const dcrRes = await request(appInstance.app)
        .post("/oauth/register")
        .send({
          client_name: "Multi Image MCP Client",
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
          `/oauth/authorize?response_type=code&client_id=${encodeURIComponent(dcrRes.body.client_id)}&redirect_uri=${encodeURIComponent("https://chatgpt.com/connector_platform_oauth_redirect")}&scope=${encodeURIComponent(scope)}&state=st-m&code_challenge=${challenge}&code_challenge_method=S256&resource=${encodeURIComponent(resource)}`,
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
          state: "st-m",
          code_challenge: challenge,
          code_challenge_method: "S256",
          resource,
        })
        .expect(302);
      const code = new URL(consentRes.headers["location"]!).searchParams.get("code")!;
      const tokenRes = await request(appInstance.app)
        .post("/oauth/token")
        .type("form")
        .send({
          grant_type: "authorization_code",
          code,
          redirect_uri: "https://chatgpt.com/connector_platform_oauth_redirect",
          client_id: dcrRes.body.client_id,
          code_verifier: verifier,
          resource,
        })
        .expect(200);

      const client = new Client({ name: "multi-img-test", version: "1.0.0" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${tokenRes.body.access_token}` } },
      });
      await client.connect(transport);

      try {
        // 1. Verify _meta["openai/fileParams"] exposes both imageFile and imageFiles
        const listed = await client.listTools();
        const createAndPubTool = listed.tools.find((t) => t.name === "create_and_publish_post");
        expect(
          (createAndPubTool?._meta as Record<string, unknown> | undefined)?.["openai/fileParams"],
        ).toEqual(["imageFile", "imageFiles"]);

        // 2. Publish 10 images in 1 post: 8 PNGs + 1 two-page PDF (= 10 images total!)
        const pdfB64 = buildMinimalPdfBase64(2);
        const mediaItems = [
          ...Array.from({ length: 8 }, (_, idx) => ({
            fileName: `photo-${idx + 1}.png`,
            mimeType: "image/png",
            base64Data: PNG_1X1_B64,
            altText: `Photo ${idx + 1}`,
          })),
          {
            fileName: "certs.pdf",
            mimeType: "application/pdf",
            base64Data: pdfB64,
            altText: "Certificate",
            convertPdfToImages: true,
          },
        ];

        const caption =
          "Launching 10-image multi-attachment publishing!\nhttps://github.com/viswafc/LINKEDIN-MCP-BY-VISWA\n#LinkedIn #MCP";
        const pub10 = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: caption,
            mediaItems,
            visibility: "PUBLIC",
            idempotencyKey: "multi-10-1111",
          },
        });
        expect(pub10.isError).toBeFalsy();
        const sc10 = pub10.structuredContent as {
          status: string;
          pdfPagesConverted: number;
          requestedMediaCount: number;
          uploadedMediaCount: number;
          submittedMediaCount: number;
          submittedText: string | null;
          publication: {
            id: string;
            mediaSnapshots: Array<{ position: number; fileName: string }>;
          };
        };
        expect(sc10.status).toBe("PUBLISHED");
        expect(sc10.pdfPagesConverted).toBe(2);
        expect(sc10.requestedMediaCount).toBe(10);
        expect(sc10.uploadedMediaCount).toBe(10);
        expect(sc10.submittedMediaCount).toBe(10);
        expect(sc10.submittedText).toBe(caption);
        expect(sc10.publication.mediaSnapshots).toHaveLength(10);
        expect(sc10.publication.mediaSnapshots[8]!.fileName).toBe("certs-page-1.png");
        expect(sc10.publication.mediaSnapshots[9]!.fileName).toBe("certs-page-2.png");
        expect(capturedMediaLists[0]).toHaveLength(10);
        expect(capturedMediaLists[0]![0]!.altText).toBe("Photo 1");

        // 3. Partial batch failure rolls back newly created assets and does NOT publish
        const assetCountBefore = await prisma.mediaAsset.count({
          where: { ownerUserId: regRes.body.user.id },
        });
        const badBatch = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Should fail on invalid second file",
            mediaItems: [
              { fileName: "good.png", mimeType: "image/png", base64Data: PNG_1X1_B64 },
              {
                fileName: "bad.png",
                mimeType: "image/png",
                base64Data: Buffer.from("corrupt").toString("base64"),
              },
            ],
            idempotencyKey: "multi-fail-1111",
          },
        });
        expect(badBatch.isError).toBe(true);
        const assetCountAfter = await prisma.mediaAsset.count({
          where: { ownerUserId: regRes.body.user.id },
        });
        expect(assetCountAfter).toBe(assetCountBefore);

        // 4. Conversational draft media management: ingest -> attach_media_to_draft (remove + reorder) -> approval invalidation
        const threeIds = (
          sc10.publication.mediaSnapshots.slice(0, 3).map((s) => s) as Array<{
            position: number;
            fileName: string;
          }>
        ).map((_, idx) => idx);
        expect(threeIds).toHaveLength(3);

        const mediaListRes = await client.callTool({ name: "list_media_assets", arguments: {} });
        const ownedIds = (mediaListRes.structuredContent as { media: Array<{ id: string }> }).media
          .slice(0, 3)
          .map((a) => a.id);

        const draftCall = await client.callTool({
          name: "create_draft",
          arguments: {
            linkedAccountId: acct.id,
            text: "Multi-image draft for reorder and approval invalidation",
            mediaAssetIds: ownedIds,
          },
        });
        const draftId = (draftCall.structuredContent as { draft: { id: string } }).draft.id;
        const v1Id = (draftCall.structuredContent as { draft: { currentVersionId: string } }).draft
          .currentVersionId;

        // Create human approval on v1 (refresh CSRF after /oauth/authorize)
        const meRefresh = await agent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
        const approveRes = await agent
          .post(`/api/v1/drafts/${draftId}/approvals`)
          .set("x-csrf-token", meRefresh.body.csrfToken)
          .send({ draftVersionId: v1Id, confirmExactContent: true })
          .expect(201);

        // Reorder images via attach_media_to_draft -> must invalidate approval!
        const reorderedCall = await client.callTool({
          name: "attach_media_to_draft",
          arguments: {
            draftId,
            mediaAssetIds: [ownedIds[2]!, ownedIds[0]!, ownedIds[1]!],
            mode: "reorder",
          },
        });
        expect(reorderedCall.isError).toBeFalsy();

        const approvalAfterReorder = await prisma.publicationApproval.findUnique({
          where: { id: approveRes.body.approval.id },
        });
        expect(approvalAfterReorder?.status).toBe("REVOKED");

        // Remove 2nd image (index 1)
        const removedCall = await client.callTool({
          name: "attach_media_to_draft",
          arguments: { draftId, mode: "remove", removeIndex: 1 },
        });
        expect(
          (
            removedCall.structuredContent as {
              draft: { currentVersion: { mediaAttachments: unknown[] } };
            }
          ).draft.currentVersion.mediaAttachments,
        ).toHaveLength(2);

        // Append via attach_media_to_draft and schedule multi-image post
        const appendCall = await client.callTool({
          name: "attach_media_to_draft",
          arguments: { draftId, mediaAssetIds: [ownedIds[1]!], mode: "append" },
        });
        expect(appendCall.isError).toBeFalsy();

        const schedMulti = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Scheduled multi-image post",
            mediaAssetIds: ownedIds.slice(0, 2),
            scheduledForUtc: new Date(Date.now() + 3600_000).toISOString(),
            timezone: "UTC",
          },
        });
        expect(schedMulti.isError).toBeFalsy();

        // Ingest batch via MCP ingest_media_from_chat items
        const batchMcp = await client.callTool({
          name: "ingest_media_from_chat",
          arguments: {
            linkedAccountId: acct.id,
            items: [
              { fileName: "m1.png", mimeType: "image/png", base64Data: PNG_1X1_B64 },
              { fileName: "m2.png", mimeType: "image/png", base64Data: PNG_1X1_B64 },
            ],
          },
        });
        expect(batchMcp.isError).toBeFalsy();

        // REST POST /api/v1/media/batch and DELETE /api/v1/media/:mediaId
        const meRest = await agent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
        const restBatch = await agent
          .post("/api/v1/media/batch")
          .set("x-csrf-token", meRest.body.csrfToken)
          .send({
            linkedAccountId: acct.id,
            items: [
              {
                fileName: "rest.png",
                mimeType: "image/png",
                base64Data: PNG_1X1_B64,
                altText: "REST alt",
                convertPdfToImages: true,
              },
            ],
          })
          .expect(201);
        const restId = restBatch.body.assets[0].asset.id as string;
        await agent
          .delete(`/api/v1/media/${restId}`)
          .set("x-csrf-token", meRest.body.csrfToken)
          .expect(200);
        await agent
          .delete(`/api/v1/media/${restId}`)
          .set("x-csrf-token", meRest.body.csrfToken)
          .expect(404);

        // Error & edge branches for ingest_media_from_chat, attach_media_to_draft, and create_and_publish_post
        expect(
          (
            await client.callTool({
              name: "ingest_media_from_chat",
              arguments: { linkedAccountId: acct.id },
            })
          ).isError,
        ).toBe(true);

        expect(
          (
            await client.callTool({
              name: "ingest_media_from_chat",
              arguments: {
                linkedAccountId: acct.id,
                imageFiles: [
                  {
                    file_id: "f1",
                    download_url: "http://127.0.0.1:9999/1.png",
                    name: "a.png",
                    mime_type: "image/png",
                    alt_text: "alt",
                  },
                ],
              },
            })
          ).isError,
        ).toBe(true);

        const ingestAttachReplace = await client.callTool({
          name: "ingest_media_from_chat",
          arguments: {
            linkedAccountId: acct.id,
            fileName: "rep.png",
            mimeType: "image/png",
            base64Data: PNG_1X1_B64,
            draftId,
            appendToDraft: false,
          },
        });
        expect(ingestAttachReplace.isError).toBeFalsy();

        expect(
          (
            await client.callTool({
              name: "attach_media_to_draft",
              arguments: { draftId, mode: "remove", removeIndex: 99 },
            })
          ).isError,
        ).toBe(true);
        expect(
          (
            await client.callTool({
              name: "attach_media_to_draft",
              arguments: { draftId, mode: "remove" },
            })
          ).isError,
        ).toBe(true);
        expect(
          (
            await client.callTool({
              name: "attach_media_to_draft",
              arguments: { draftId, mode: "reorder" },
            })
          ).isError,
        ).toBe(true);

        const remById = await client.callTool({
          name: "attach_media_to_draft",
          arguments: { draftId, mode: "remove", removeMediaAssetId: ownedIds[0]! },
        });
        expect(remById.isError).toBeFalsy();

        expect(
          (
            await client.callTool({
              name: "create_and_publish_post",
              arguments: {
                text: "SSRF imageFiles",
                imageFiles: [{ file_id: "f2", download_url: "http://127.0.0.1:9999/2.png" }],
              },
            })
          ).isError,
        ).toBe(true);

        expect(
          (
            await client.callTool({
              name: "create_and_publish_post",
              arguments: {
                text: "Unsupported MIME",
                mediaItems: [{ fileName: "a.bmp", mimeType: "image/bmp", base64Data: PNG_1X1_B64 }],
              },
            })
          ).isError,
        ).toBe(true);

        expect(
          (
            await client.callTool({
              name: "create_and_publish_post",
              arguments: {
                text: "PDF with convertPdfToImages=false",
                mediaItems: [
                  {
                    fileName: "c.pdf",
                    mimeType: "application/pdf",
                    base64Data: pdfB64,
                    convertPdfToImages: false,
                  },
                ],
              },
            })
          ).isError,
        ).toBe(true);

        // Switch back to REVIEW and test create_and_publish_post with multi-image in REVIEW mode
        const meMode = await agent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
        await agent
          .patch(`/api/v1/linkedin/accounts/${acct.id}/publishing-policy`)
          .set("x-csrf-token", meMode.body.csrfToken)
          .send({ publishingMode: "REVIEW" })
          .expect(200);
        const revMulti = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Review mode multi-image",
            mediaAssetIds: ownedIds.slice(0, 2),
          },
        });
        expect((revMulti.structuredContent as { status: string }).status).toBe("APPROVAL_REQUIRED");

        // DRAFT_ONLY mode with mediaAttachments
        await agent
          .patch(`/api/v1/linkedin/accounts/${acct.id}/publishing-policy`)
          .set("x-csrf-token", meMode.body.csrfToken)
          .send({ publishingMode: "DRAFT_ONLY" })
          .expect(200);
        const draftOnlyMulti = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Draft only multi-image",
            mediaAttachments: [{ mediaAssetId: ownedIds[0]!, altText: "Alt 0" }],
          },
        });
        expect((draftOnlyMulti.structuredContent as { status: string }).status).toBe("DRAFT_SAVED");

        // Update draft with mediaAssetIds and test attach_media_to_draft single mediaAssetId replace
        const updDraft = await client.callTool({
          name: "update_draft",
          arguments: {
            draftId,
            expectedVersionCount: (remById.structuredContent as { draft: { versionCount: number } })
              .draft.versionCount,
            mediaAssetIds: ownedIds.slice(0, 2),
          },
        });
        expect(updDraft.isError).toBeFalsy();

        const repSingle = await client.callTool({
          name: "attach_media_to_draft",
          arguments: { draftId, mediaAssetId: ownedIds[0]!, mode: "replace" },
        });
        expect(repSingle.isError).toBeFalsy();

        // 21 items in create_and_publish_post exceeds limit
        const tooManyItems = Array.from({ length: 21 }, (_, idx) => ({
          fileName: `ex-${idx}.png`,
          mimeType: "image/png",
          base64Data: PNG_1X1_B64,
        }));
        expect(
          (
            await client.callTool({
              name: "create_and_publish_post",
              arguments: { text: "Too many", mediaItems: tooManyItems },
            })
          ).isError,
        ).toBe(true);

        // WebP in mediaItems batch
        const webp1x1 = await (
          await import("sharp")
        )
          .default(Buffer.from(PNG_1X1_B64, "base64"))
          .webp()
          .toBuffer();
        const webpBatch = await client.callTool({
          name: "ingest_media_from_chat",
          arguments: {
            linkedAccountId: acct.id,
            items: [
              {
                fileName: "w.webp",
                mimeType: "image/webp",
                base64Data: webp1x1.toString("base64"),
              },
            ],
          },
        });
        expect(webpBatch.isError).toBeFalsy();

        // Scheduled multi-image publish via create_and_publish_post in DIRECT mode
        const meRes = await agent.get("/api/v1/auth/me?refreshCsrf=1").expect(200);
        const freshCsrf = meRes.body.csrfToken as string;
        await agent
          .patch(`/api/v1/linkedin/accounts/${acct.id}/publishing-policy`)
          .set("x-csrf-token", freshCsrf)
          .send({ publishingMode: "DIRECT" })
          .expect(200);

        const futureIso = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
        const schedRes = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Scheduled multi-image post",
            mediaAssetIds: ownedIds.slice(0, 2),
            scheduledForUtc: futureIso,
            timezone: "UTC",
          },
        });
        expect(schedRes.isError).toBeFalsy();
        expect((schedRes.structuredContent as { status: string }).status).toBe("SCHEDULED");

        // create_draft with mediaAttachments + attach_media_to_draft append + create_and_publish_post with single mediaAssetId
        const dWithMedia = await client.callTool({
          name: "create_draft",
          arguments: {
            linkedAccountId: acct.id,
            text: "Draft with mediaAttachments",
            mediaAttachments: [{ mediaAssetId: ownedIds[0]!, altText: "First alt" }],
          },
        });
        expect(dWithMedia.isError).toBeFalsy();
        const pubSingleRes = await client.callTool({
          name: "create_and_publish_post",
          arguments: {
            text: "Single mediaAssetId direct publish",
            mediaAssetId: ownedIds[0]!,
            visibility: "CONNECTIONS",
          },
        });
        expect(pubSingleRes.isError).toBeFalsy();
      } finally {
        await client.close();
      }
    });
  },
);
