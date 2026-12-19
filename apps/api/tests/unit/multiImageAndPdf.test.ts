import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../src/config/env.js";
import { createAuditService } from "../../src/modules/audit/audit.service.js";
import { createDraftService } from "../../src/modules/drafts/draft.service.js";
import { createPreviewService } from "../../src/modules/previews/preview.service.js";
import {
  createLinkedInPublishingProvider,
  formatLinkedInCommentary,
} from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import { createMediaService } from "../../src/modules/media/media.service.js";
import { createObjectStorageAdapter } from "../../src/modules/media/objectStorage.js";
import { convertPdfToPngPages } from "../../src/modules/media/pdfConverter.js";
import { computeContentHash } from "../../src/modules/publishing/canonicalIntent.js";
import { createPublishingService } from "../../src/modules/publishing/publishing.service.js";
import { generateClientConfig } from "../../src/modules/system/interoperability.js";
import {
  timingSafeEqualStrings,
  verifyPassword,
  verifyPkceS256,
} from "../../src/security/cryptoTokens.js";

/** Builds a minimal valid multi-page PDF buffer in pure ASCII for unit testing. */
function buildMinimalPdf(pageCount: number): Uint8Array {
  const objects: string[] = [];
  const kidsRefs: string[] = [];
  // 1: Catalog, 2: Pages, 3..3+pageCount-1: Page objects
  for (let i = 0; i < pageCount; i += 1) {
    const objId = 3 + i;
    kidsRefs.push(`${objId} 0 R`);
    objects.push(
      `${objId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] >>\nendobj\n`,
    );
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
  return Buffer.from(body, "utf8");
}

describe("Multi-Image LinkedIn Publishing, Hashing & PDF Conversion", () => {
  const baseIntent = {
    canonicalizationVersion: "1.0" as const,
    operation: "PUBLISH_PERSONAL_TEXT_POST" as const,
    ownerUserId: "u1",
    linkedAccountId: "a1",
    providerAuthorUrn: "urn:li:person:abc",
    draftId: "d1",
    draftVersionId: "v1",
    text: "Hello LinkedIn (v1.0.0)!\nhttps://github.com/viswafc/LINKEDIN-MCP-BY-VISWA\n#MCP #AI",
    visibility: "PUBLIC" as const,
    feedDistribution: "MAIN_FEED" as const,
  };

  it("escapes Little Text reserved characters while preserving complete URLs and hashtags", () => {
    const escaped = formatLinkedInCommentary(baseIntent.text);
    expect(escaped).toContain("https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA");
    expect(escaped).toContain("\\(v1.0.0\\)");
    expect(escaped).toContain("\\#MCP \\#AI");
  });

  it("submits text-only, 1-image, 2-image, 10-image, and 20-image payloads and rejects >20 images", async () => {
    const capturedPayloads: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedPayloads.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response("", {
        status: 201,
        headers: { "x-restli-id": `urn:li:share:${capturedPayloads.length}` },
      });
    });
    const provider = createLinkedInPublishingProvider(fetchMock as unknown as typeof fetch);
    const ctx = { accessToken: "tok", apiVersion: "202509", timeoutMs: 5000 };

    // Text-only
    const r0 = await provider.publishTextPost(ctx, baseIntent);
    expect(r0.kind).toBe("PUBLISHED");
    expect(capturedPayloads[0]?.["content"]).toBeUndefined();

    // 1-image
    const r1 = await provider.publishTextPost(ctx, baseIntent, [
      { providerAssetUrn: "urn:li:image:1", mediaType: "IMAGE", altText: "First alt" },
    ]);
    expect(r1.kind).toBe("PUBLISHED");
    expect(capturedPayloads[1]?.["content"]).toEqual({
      media: { id: "urn:li:image:1", altText: "First alt" },
    });

    // 2-image
    const r2 = await provider.publishTextPost(ctx, baseIntent, [
      { providerAssetUrn: "urn:li:image:1", mediaType: "IMAGE", altText: "One" },
      { providerAssetUrn: "urn:li:image:2", mediaType: "IMAGE" },
    ]);
    expect(r2.kind).toBe("PUBLISHED");
    expect(capturedPayloads[2]?.["content"]).toEqual({
      multiImage: {
        images: [{ id: "urn:li:image:1", altText: "One" }, { id: "urn:li:image:2" }],
      },
    });

    // 10-image
    const ten = Array.from({ length: 10 }, (_, i) => ({
      providerAssetUrn: `urn:li:image:${i + 1}`,
      mediaType: "IMAGE" as const,
      altText: `Slide ${i + 1}`,
    }));
    const r10 = await provider.publishTextPost(ctx, baseIntent, ten);
    expect(r10.kind).toBe("PUBLISHED");
    expect(
      (capturedPayloads[3]?.["content"] as { multiImage: { images: unknown[] } }).multiImage.images,
    ).toHaveLength(10);

    // 20-image (max)
    const twenty = Array.from({ length: 20 }, (_, i) => ({
      providerAssetUrn: `urn:li:image:${i + 1}`,
      mediaType: "IMAGE" as const,
    }));
    const r20 = await provider.publishTextPost(ctx, baseIntent, twenty);
    expect(r20.kind).toBe("PUBLISHED");
    expect(
      (capturedPayloads[4]?.["content"] as { multiImage: { images: unknown[] } }).multiImage.images,
    ).toHaveLength(20);

    // 21-image (excess -> fails without calling fetch)
    const twentyOne = Array.from({ length: 21 }, (_, i) => ({
      providerAssetUrn: `urn:li:image:${i + 1}`,
      mediaType: "IMAGE" as const,
    }));
    const r21 = await provider.publishTextPost(ctx, baseIntent, twentyOne);
    expect(r21.kind).toBe("FAILED");

    // Multi-media with non-IMAGE -> fails without calling fetch
    const rNonImg = await provider.publishTextPost(ctx, baseIntent, [
      { providerAssetUrn: "urn:li:image:1", mediaType: "IMAGE" },
      { providerAssetUrn: "urn:li:video:2", mediaType: "VIDEO" },
    ]);
    expect(rNonImg.kind).toBe("FAILED");
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("changes canonical content hash when images are added, removed, reordered, or altText changes", () => {
    const h0 = computeContentHash("Post", "PUBLIC", []);
    const h1 = computeContentHash("Post", "PUBLIC", "m1");
    const h1Compat = computeContentHash("Post", "PUBLIC", [{ mediaAssetId: "m1" }]);
    expect(h1).toBe(h1Compat);

    const h2a = computeContentHash("Post", "PUBLIC", [
      { mediaAssetId: "m1", altText: "A" },
      { mediaAssetId: "m2", altText: "B" },
    ]);
    const h2b = computeContentHash("Post", "PUBLIC", [
      { mediaAssetId: "m2", altText: "B" },
      { mediaAssetId: "m1", altText: "A" },
    ]);
    const h2c = computeContentHash("Post", "PUBLIC", [
      { mediaAssetId: "m1", altText: "Changed" },
      { mediaAssetId: "m2", altText: "B" },
    ]);
    expect(new Set([h0, h1, h2a, h2b, h2c]).size).toBe(5);
  });

  it("converts multi-page PDFs to ordered PNG images and rejects invalid or oversized page counts", async () => {
    const pdfBytes = buildMinimalPdf(2);
    const pages = await convertPdfToPngPages({ bytes: pdfBytes, fileName: "certificate.pdf" });
    expect(pages).toHaveLength(2);
    expect(pages[0]!.fileName).toBe("certificate-page-1.png");
    expect(pages[1]!.fileName).toBe("certificate-page-2.png");
    // PNG magic bytes
    expect(pages[0]!.bytes[0]).toBe(0x89);
    expect(pages[0]!.bytes[1]).toBe(0x50);

    await expect(
      convertPdfToPngPages({ bytes: Buffer.from("not a pdf"), fileName: "bad.pdf" }),
    ).rejects.toThrow(/Invalid PDF/);

    await expect(
      convertPdfToPngPages({ bytes: pdfBytes, fileName: "certificate.pdf", maxPages: 1 }),
    ).rejects.toThrow(/exceeds the maximum/);

    await expect(
      convertPdfToPngPages({ bytes: new Uint8Array(0), fileName: "empty.pdf" }),
    ).rejects.toThrow(/between 1 byte/);
  });

  it("handles ingestFromChatBatch edge cases (empty list, invalid URL, HTTP redirect/error)", async () => {
    const cfg = parseEnv({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/test",
      CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 42).toString("base64"),
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
    });
    const fakePrisma = {
      mediaAsset: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
      linkedAccount: { findFirst: async () => null },
    };
    const fetchStub = vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      if (s.includes("redir")) {
        return new Response("", {
          status: 302,
          headers: { location: "https://cdn.example.com/final.png" },
        });
      }
      return new Response("not found", { status: 404 });
    });
    const mediaSvc = createMediaService({
      prisma: fakePrisma as unknown as never,
      config: cfg,
      mediaProvider: {
        isLiveHttpProvider: false,
        initializeUpload: async () => ({ uploadUrl: "https://u", assetUrn: "urn:li:image:1" }),
      },
      fetchImpl: fetchStub as unknown as typeof fetch,
      audit: createAuditService(null),
    });

    await expect(
      mediaSvc.ingestFromChatBatch({ userId: "u1", linkedAccountId: "a1", items: [] }),
    ).resolves.toEqual({ assets: [], pdfPagesConverted: 0 });

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [{ fileName: "a.png", mimeType: "image/png", sourceUrl: "not-a-url" }],
      }),
    ).rejects.toThrow(/Invalid sourceUrl/);

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          {
            fileName: "a.png",
            mimeType: "image/png",
            sourceUrl: "https://cdn.example.com/redir",
          },
        ],
      }),
    ).rejects.toThrow(/HTTP 404/);

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          { fileName: "a.png", mimeType: "image/png", sourceUrl: "http://example.com/a.png" },
        ],
      }),
    ).rejects.toThrow(/public HTTPS URL/);

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [{ fileName: "a.png", mimeType: "image/png", sourceUrl: "https://127.0.0.1/a.png" }],
      }),
    ).rejects.toThrow(/public HTTPS URL/);

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [{ fileName: "a.png", mimeType: "image/png" }],
      }),
    ).rejects.toThrow(/Either base64Data or sourceUrl/);

    // DraftService validation branches (>20 attachments, non-IMAGE multi-media, missing asset)
    const draftPrisma = {
      linkedAccount: { findFirst: async () => ({ id: "a1", userId: "u1" }) },
      mediaAsset: {
        findMany: async () => [
          { id: "m1", mediaType: "VIDEO" },
          { id: "m2", mediaType: "IMAGE" },
        ],
      },
    };
    const draftSvc = createDraftService({
      prisma: draftPrisma as unknown as never,
      audit: createAuditService(null),
    });
    await expect(
      draftSvc.createDraft({
        userId: "u1",
        linkedAccountId: "a1",
        text: "Too many",
        visibility: "PUBLIC",
        mediaAssetIds: Array.from(
          { length: 21 },
          (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
        ),
      }),
    ).rejects.toThrow(/cannot exceed 20/);

    await expect(
      draftSvc.createDraft({
        userId: "u1",
        linkedAccountId: "a1",
        text: "Mixed video",
        visibility: "PUBLIC",
        mediaAssetIds: ["m1", "m2"],
      }),
    ).rejects.toThrow(/only support IMAGE/);

    await expect(
      draftSvc.createDraft({
        userId: "u1",
        linkedAccountId: "a1",
        text: "Missing asset",
        visibility: "PUBLIC",
        mediaAssetIds: ["missing-id"],
      }),
    ).rejects.toThrow(/Media asset not found/);

    // Rollback on initializeUpload failure + JPEG/GIF magic bytes + DOCUMENT ingest
    let deleteCalled = false;
    const rollbackPrisma = {
      mediaAsset: {
        findMany: async () => [],
        create: async ({ data }: { data: Record<string, unknown> }) => ({
          id: "00000000-0000-4000-8000-000000000099",
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        deleteMany: async () => {
          deleteCalled = true;
          return { count: 1 };
        },
      },
      linkedAccount: {
        findFirst: async () => ({
          id: "a1",
          userId: "u1",
          status: "CONNECTED",
          providerSubject: "sub1",
          credential: null,
        }),
      },
    };
    let initCount = 0;
    const rollbackMediaSvc = createMediaService({
      prisma: rollbackPrisma as unknown as never,
      config: cfg,
      mediaProvider: {
        isLiveHttpProvider: false,
        initializeUpload: async () => {
          initCount += 1;
          if (initCount === 2) throw new Error("LinkedIn init error");
          return { uploadUrl: "https://u", assetUrn: `urn:li:image:${initCount}` };
        },
      },
      audit: createAuditService(null),
    });

    const jpgBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
    const gifBytes = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]).toString("base64");
    await expect(
      rollbackMediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          { fileName: "a.jpg", mimeType: "image/jpeg", base64Data: jpgBytes },
          { fileName: "b.gif", mimeType: "image/gif", base64Data: gifBytes },
        ],
      }),
    ).rejects.toThrow(/LinkedIn init error/);
    expect(deleteCalled).toBe(true);

    const docRes = await rollbackMediaSvc.ingestFromChat({
      userId: "u1",
      linkedAccountId: "a1",
      mediaType: "DOCUMENT",
      fileName: "deck.pdf",
      mimeType: "application/pdf",
      base64Data: Buffer.from(buildMinimalPdf(1)).toString("base64"),
    });
    expect(docRes.asset.mediaType).toBe("DOCUMENT");

    const nullDbMediaSvc = createMediaService({
      prisma: null,
      config: cfg,
      mediaProvider: {
        isLiveHttpProvider: false,
        initializeUpload: async () => ({ uploadUrl: "u", assetUrn: "a" }),
      },
      audit: createAuditService(null),
    });
    await expect(nullDbMediaSvc.deleteMediaAsset("u1", "m1")).rejects.toThrow(/Database/);
    await expect(nullDbMediaSvc.cleanupAbandonedMedia()).resolves.toBe(0);

    // PreviewService multi-media warning branch
    const prevPrisma = {
      postDraft: {
        findFirst: async () => ({
          id: "d1",
          ownerUserId: "u1",
          linkedAccountId: "a1",
          linkedAccount: {
            id: "a1",
            displayName: "V",
            status: "CONNECTED",
            grantedScopes: ["w_member_social"],
            tokenExpiresAt: null,
            credential: { status: "ACTIVE" },
          },
          versions: [
            {
              id: "v1",
              versionNumber: 1,
              text: "Hello",
              visibility: "PUBLIC",
              contentHash: "a".repeat(64),
              mediaAsset: null,
              mediaItems: [
                {
                  id: "mi1",
                  mediaAssetId: "m1",
                  position: 0,
                  altText: "Alt",
                  mediaAsset: {
                    id: "m1",
                    ownerUserId: "u1",
                    linkedAccountId: "a1",
                    mediaType: "IMAGE",
                    mimeType: "image/png",
                    fileName: "pending.png",
                    fileSizeBytes: 100,
                    sha256: "b".repeat(64),
                    providerAssetUrn: null,
                    status: "INITIALIZED",
                    createdAt: new Date(),
                    updatedAt: new Date(),
                  },
                },
              ],
            },
          ],
        }),
      },
    };
    const previewSvc = createPreviewService({
      prisma: prevPrisma as unknown as never,
      audit: createAuditService(null),
    });
    const prevOut = await previewSvc.generatePreview({ userId: "u1", draftId: "d1" });
    expect(prevOut.validation.warnings[0]).toContain("INITIALIZED");
    expect(prevOut.mediaAssets).toHaveLength(1);
  });

  it("covers objectStorage adapter unconfigured, signed PUT/DELETE, and HTTP failure", async () => {
    const disabled = createObjectStorageAdapter({});
    expect(disabled.enabled).toBe(false);
    await expect(
      disabled.putObject({ key: "k", contentType: "image/png", body: new Uint8Array([1]) }),
    ).rejects.toThrow("Object storage is not configured");
    await expect(disabled.deleteObject("k")).resolves.toBeUndefined();

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200 })
      .mockResolvedValueOnce({ ok: true, status: 204 })
      .mockResolvedValueOnce({ ok: false, status: 403 });

    const enabled = createObjectStorageAdapter({
      endpoint: "https://s3.example.com/",
      bucket: "test-bucket",
      region: "us-east-1",
      accessKeyId: "AKIA_TEST",
      secretAccessKey: "SECRET_TEST",
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(enabled.enabled).toBe(true);
    const putRes = await enabled.putObject({
      key: "/folder/file.png",
      contentType: "image/png",
      body: new Uint8Array([1, 2, 3]),
    });
    expect(putRes.url).toBe("https://s3.example.com/test-bucket/folder/file.png");
    await enabled.deleteObject("folder/file.png");
    await expect(enabled.deleteObject("folder/file.png")).rejects.toThrow(
      "Object storage DELETE failed with HTTP 403",
    );
  });

  it("enforces multi-media validation rules in PublishingService before provider publish", async () => {
    const config = parseEnv({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/linkedin_mcp_test",
      HOST: "127.0.0.1",
      PORT: "3000",
      APP_BASE_URL: "http://127.0.0.1:3000",
      WEB_BASE_URL: "http://127.0.0.1:5173",
      CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173",
      MCP_ALLOWED_HOSTS: "127.0.0.1:3000",
    });

    const baseApproval = (
      mediaItems: Array<{ mediaAsset: Record<string, unknown>; altText: string | null }>,
    ) => ({
      id: "app1",
      ownerUserId: "u1",
      linkedAccountId: "a1",
      draftId: "d1",
      draftVersionId: "v1",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60_000),
      contentHash: computeContentHash(
        "Hello",
        "PUBLIC",
        mediaItems.map((m) => ({
          mediaAssetId: m.mediaAsset.id as string,
          altText: m.altText,
        })),
      ),
      approvedText: "Hello",
      visibility: "PUBLIC",
      draft: { currentVersionId: "v1" },
      linkedAccount: {
        id: "a1",
        status: "CONNECTED",
        providerAccountId: "member1",
        credential: {
          id: "c1",
          status: "ACTIVE",
          scopes: ["w_member_social"],
          expiresAt: new Date(Date.now() + 60_000),
        },
      },
      draftVersion: {
        id: "v1",
        bodyText: "Hello",
        visibility: "PUBLIC",
        mediaAssetId: mediaItems[0]?.mediaAsset.id ?? null,
        mediaAsset: mediaItems[0]?.mediaAsset ?? null,
        mediaItems: mediaItems.map((m, idx) => ({
          id: `mi-${idx}`,
          mediaAssetId: m.mediaAsset.id,
          position: idx,
          altText: m.altText,
          mediaAsset: m.mediaAsset,
        })),
      },
    });

    const makeMockDb = (
      mediaItems: Array<{ mediaAsset: Record<string, unknown>; altText: string | null }>,
    ) => ({
      idempotencyRecord: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
      $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          idempotencyRecord: { create: vi.fn().mockResolvedValue({}) },
          publicationApproval: {
            findFirst: vi.fn().mockResolvedValue(baseApproval(mediaItems)),
          },
        }),
      ),
    });

    const mockProvider = {
      isLiveHttpProvider: false,
      publishTextPost: vi.fn(),
      getPostStatus: vi.fn(),
    };

    const nonReadySvc = createPublishingService({
      prisma: makeMockDb([
        {
          altText: null,
          mediaAsset: {
            id: "m1",
            mediaType: "IMAGE",
            status: "INITIALIZED",
            providerAssetUrn: null,
            mimeType: "image/png",
            fileName: "a.png",
            fileSizeBytes: 100,
          },
        },
      ]) as unknown as never,
      config,
      vault: { decrypt: vi.fn() } as unknown as never,
      publishingProvider: mockProvider as unknown as never,
      audit: createAuditService(null),
    });
    await expect(
      nonReadySvc.publishApprovedDraft({
        userId: "u1",
        approvalId: "app1",
        idempotencyKey: "idem-nonready-1234",
      }),
    ).rejects.toThrow("not READY for publication");

    const twentyOneItems = Array.from({ length: 21 }, (_, idx) => ({
      altText: null,
      mediaAsset: {
        id: `m-${idx}`,
        ownerUserId: "u1",
        mediaType: "IMAGE",
        status: "READY",
        providerAssetUrn: `urn:li:image:${idx}`,
        mimeType: "image/png",
        fileName: `${idx}.png`,
        fileSizeBytes: 100,
      },
    }));
    const tooManySvc = createPublishingService({
      prisma: makeMockDb(twentyOneItems) as unknown as never,
      config,
      vault: { decrypt: vi.fn() } as unknown as never,
      publishingProvider: mockProvider as unknown as never,
      audit: createAuditService(null),
    });
    await expect(
      tooManySvc.publishApprovedDraft({
        userId: "u1",
        approvalId: "app1",
        idempotencyKey: "idem-toomany-1234",
      }),
    ).rejects.toThrow("maximum supported LinkedIn image count (20)");

    const mixedTypeSvc = createPublishingService({
      prisma: makeMockDb([
        {
          altText: null,
          mediaAsset: {
            id: "m1",
            ownerUserId: "u1",
            mediaType: "IMAGE",
            status: "READY",
            providerAssetUrn: "urn:li:image:1",
            mimeType: "image/png",
            fileName: "1.png",
            fileSizeBytes: 100,
          },
        },
        {
          altText: null,
          mediaAsset: {
            id: "m2",
            ownerUserId: "u1",
            mediaType: "VIDEO",
            status: "READY",
            providerAssetUrn: "urn:li:video:2",
            mimeType: "video/mp4",
            fileName: "2.mp4",
            fileSizeBytes: 100,
          },
        },
      ]) as unknown as never,
      config,
      vault: { decrypt: vi.fn() } as unknown as never,
      publishingProvider: mockProvider as unknown as never,
      audit: createAuditService(null),
    });
    await expect(
      mixedTypeSvc.publishApprovedDraft({
        userId: "u1",
        approvalId: "app1",
        idempotencyKey: "idem-mixed-1234",
      }),
    ).rejects.toThrow("Multi-image LinkedIn posts only support IMAGE attachments.");

    // publishDirectDraft mode & idempotency guards
    const directGuardsSvc = createPublishingService({
      prisma: {
        idempotencyRecord: {
          findUnique: vi
            .fn()
            .mockResolvedValueOnce({ publicationId: "pub-other" })
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null),
        },
        publication: {
          findFirst: vi.fn().mockResolvedValueOnce({
            id: "pub-other",
            ownerUserId: "u1",
            linkedAccountId: "a1",
            draftId: "other-draft",
            draftVersionId: "v1",
            approvalId: null,
            status: "PUBLISHED",
            authorizationMode: "DIRECT",
            provider: "linkedin",
            providerPostId: "urn:li:share:1",
            approvedText: "x",
            visibility: "PUBLIC",
            contentHash: "h",
            idempotencyKey: "k1",
            lastErrorCategory: null,
            safeErrorMessage: null,
            requestedMediaCount: 0,
            uploadedMediaCount: 0,
            submittedMediaCount: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            publishedAt: new Date(),
            attempts: [],
          }),
        },
        postDraft: {
          findFirst: vi
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
              id: "d1",
              linkedAccountId: "a1",
              linkedAccount: { publishingMode: "DRAFT_ONLY" },
              versions: [{ id: "v1" }],
            })
            .mockResolvedValueOnce({
              id: "d1",
              linkedAccountId: "a1",
              linkedAccount: { publishingMode: "REVIEW" },
              versions: [{ id: "v1" }],
            }),
        },
      } as unknown as never,
      config,
      vault: { decrypt: vi.fn() } as unknown as never,
      publishingProvider: mockProvider as unknown as never,
      audit: createAuditService(null),
    });

    await expect(
      directGuardsSvc.publishDirectDraft({
        userId: "u1",
        draftId: "d1",
        idempotencyKey: "idem-diff-draft",
      }),
    ).rejects.toThrow("different draft");
    await expect(
      directGuardsSvc.publishDirectDraft({
        userId: "u1",
        draftId: "d1",
        idempotencyKey: "idem-missing-draft",
      }),
    ).rejects.toThrow("Draft not found");
    await expect(
      directGuardsSvc.publishDirectDraft({
        userId: "u1",
        draftId: "d1",
        idempotencyKey: "idem-draft-only",
      }),
    ).rejects.toThrow("Draft-Only mode");
    await expect(
      directGuardsSvc.publishDirectDraft({
        userId: "u1",
        draftId: "d1",
        idempotencyKey: "idem-review-mode",
      }),
    ).rejects.toThrow("Review mode");
  });

  it("handles deleteMediaAsset and PDF ingestion with convertPdfToImages=false", async () => {
    const deleteMany = vi
      .fn()
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });
    const mediaSvc = createMediaService({
      prisma: {
        linkedAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: "a1",
            ownerUserId: "u1",
            status: "CONNECTED",
            providerAccountId: "member1",
            credential: {
              id: "c1",
              status: "ACTIVE",
              encryptedAccessToken: "enc",
              iv: "iv",
              authTag: "tag",
            },
          }),
        },
        mediaAsset: { deleteMany },
      } as unknown as never,
      config: parseEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/linkedin_mcp_test",
        HOST: "127.0.0.1",
        PORT: "3000",
        APP_BASE_URL: "http://127.0.0.1:3000",
        WEB_BASE_URL: "http://127.0.0.1:5173",
        CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173",
        MCP_ALLOWED_HOSTS: "127.0.0.1:3000",
      }),
      vault: { decrypt: vi.fn().mockReturnValue("tok") } as unknown as never,
      mediaProvider: {
        isLiveHttpProvider: false,
        initializeUpload: vi.fn(),
        uploadBinary: vi.fn(),
      } as unknown as never,
      objectStorage: createObjectStorageAdapter({}),
      audit: createAuditService(null),
    });

    await expect(mediaSvc.deleteMediaAsset("u1", "m1")).resolves.toBeUndefined();
    await expect(mediaSvc.deleteMediaAsset("u1", "missing")).rejects.toThrow(
      "Media asset not found",
    );

    const pdfBytes = buildMinimalPdf(1);
    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          {
            fileName: "doc.pdf",
            mimeType: "application/pdf",
            base64Data: Buffer.from(pdfBytes).toString("base64"),
            convertPdfToImages: false,
          },
        ],
      }),
    ).rejects.toThrow("convertPdfToImages");

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          {
            fileName: "bad.svg",
            mimeType: "image/svg+xml",
            base64Data: Buffer.from("<svg/>").toString("base64"),
          },
        ],
      }),
    ).rejects.toThrow("Unsupported MIME type");

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          {
            fileName: "fake.png",
            mimeType: "image/png",
            base64Data: Buffer.from("not-a-png").toString("base64"),
          },
        ],
      }),
    ).rejects.toThrow("magic bytes");

    const validPngB64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: Array.from({ length: 21 }, (_, idx) => ({
          fileName: `${idx}.png`,
          mimeType: "image/png",
          base64Data: validPngB64,
        })),
      }),
    ).rejects.toThrow("exceed LinkedIn limit of 20");

    await expect(
      mediaSvc.ingestFromChatBatch({
        userId: "u1",
        linkedAccountId: "a1",
        items: [
          ...Array.from({ length: 20 }, (_, idx) => ({
            fileName: `${idx}.png`,
            mimeType: "image/png",
            base64Data: validPngB64,
          })),
          {
            fileName: "extra.pdf",
            mimeType: "application/pdf",
            base64Data: Buffer.from(pdfBytes).toString("base64"),
          },
        ],
      }),
    ).rejects.toThrow("exceed LinkedIn limit of 20");
  });

  it("generates client config snippets with and without baseUrlOverride", () => {
    const config = parseEnv({
      NODE_ENV: "development",
      DATABASE_URL: "postgresql://user:pass@127.0.0.1:5432/linkedin_mcp_test",
      HOST: "127.0.0.1",
      PORT: "3000",
      APP_BASE_URL: "http://127.0.0.1:3000",
      WEB_BASE_URL: "http://127.0.0.1:5173",
      CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173",
      MCP_ALLOWED_HOSTS: "127.0.0.1:3000",
    });
    const cursorCfg = generateClientConfig(config, "cursor", "https://mcp.example.com/");
    expect(cursorCfg.targetFile).toBe(".cursor/mcp.json");
    expect(JSON.stringify(cursorCfg.configSnippet)).toContain("https://mcp.example.com/mcp");
    const chatgptCfg = generateClientConfig(config, "chatgpt");
    expect(chatgptCfg.remoteHttpsRequired).toBe(true);
    expect(() => generateClientConfig(config, "unknown-client")).toThrow(
      "Unsupported integration client identifier",
    );
  });

  it("handles DraftService not-found and version conflict guards", async () => {
    const draftSvc = createDraftService({
      prisma: {
        postDraft: {
          findFirst: vi
            .fn()
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce({
              id: "d1",
              ownerUserId: "u1",
              linkedAccountId: "a1",
              versionCount: 2,
              status: "ACTIVE",
              archivedAt: null,
            })
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null)
            .mockResolvedValueOnce(null),
        },
        linkedAccount: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
      } as unknown as never,
      audit: createAuditService(null),
    });

    await expect(
      draftSvc.createDraft({
        userId: "u1",
        linkedAccountId: "missing-acct",
        text: "Hello",
        visibility: "PUBLIC",
      }),
    ).rejects.toThrow();

    await expect(
      draftSvc.updateDraft({
        userId: "u1",
        draftId: "missing",
        text: "Hello",
        visibility: "PUBLIC",
        expectedVersionCount: 1,
      }),
    ).rejects.toThrow();

    await expect(
      draftSvc.updateDraft({
        userId: "u1",
        draftId: "d1",
        text: "Hello",
        visibility: "PUBLIC",
        expectedVersionCount: 1,
      }),
    ).rejects.toThrow();

    await expect(draftSvc.getDraft("u1", "missing")).rejects.toThrow();
    await expect(
      draftSvc.archiveOrDeleteDraft({ userId: "u1", draftId: "missing", archiveOnly: false }),
    ).rejects.toThrow();

    const nullPreviewSvc = createPreviewService({
      prisma: null,
      audit: createAuditService(null),
    });
    await expect(nullPreviewSvc.generatePreview({ userId: "u1", draftId: "d1" })).rejects.toThrow(
      "Database is not configured",
    );

    expect(await verifyPassword("malformed-hash", "secret")).toBe(false);
    expect(verifyPkceS256("verifier", "short")).toBe(false);
    expect(timingSafeEqualStrings("abc", "abcd")).toBe(false);
    expect(timingSafeEqualStrings("abc", "abc")).toBe(true);

    const nullPubSvc = createPublishingService({
      prisma: null,
      config: parseEnv({
        NODE_ENV: "test",
        HOST: "127.0.0.1",
        PORT: "3000",
        APP_BASE_URL: "http://127.0.0.1:3000",
        WEB_BASE_URL: "http://127.0.0.1:5173",
        CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173",
        MCP_ALLOWED_HOSTS: "127.0.0.1:3000",
      }),
      vault: { decrypt: vi.fn() } as unknown as never,
      publishingProvider: {
        isLiveHttpProvider: false,
        publishTextPost: vi.fn(),
        getPostStatus: vi.fn(),
      } as unknown as never,
      audit: createAuditService(null),
    });
    await expect(
      nullPubSvc.publishApprovedDraft({
        userId: "u1",
        approvalId: "a1",
        idempotencyKey: "k-null",
      }),
    ).rejects.toThrow("Database is not configured");
  });
});
