import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "../../src/config/env.js";
import { createAuditService } from "../../src/modules/audit/audit.service.js";
import { createLinkedInPublishingProvider } from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import {
  createLiveMediaProvider,
  createMediaService,
} from "../../src/modules/media/media.service.js";
import { createObjectStorageAdapter } from "../../src/modules/media/objectStorage.js";
import { buildCanonicalIntent } from "../../src/modules/publishing/canonicalIntent.js";
import { createCredentialVault } from "../../src/security/credentialVault.js";

describe("Cloud Object Storage & Live LinkedIn Media Publishing", () => {
  it("supports disabled and SigV4 S3/R2-compatible object storage", async () => {
    const disabled = createObjectStorageAdapter({});
    expect(disabled.enabled).toBe(false);
    await expect(
      disabled.putObject({ key: "k", contentType: "image/png", body: new Uint8Array([1, 2]) }),
    ).rejects.toThrow(/not configured/);
    await expect(disabled.deleteObject("k")).resolves.toBeUndefined();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const r2 = createObjectStorageAdapter({
      endpoint: "https://example.r2.cloudflarestorage.com",
      bucket: "linkedin-media",
      region: "auto",
      accessKeyId: "AKIAEXAMPLE",
      secretAccessKey: "secret-key-example",
      fetchImpl: fetchMock,
    });
    expect(r2.enabled).toBe(true);

    const putRes = await r2.putObject({
      key: "user1/banner.png",
      contentType: "image/png",
      body: new Uint8Array([137, 80, 78, 71]),
    });
    expect(putRes.url).toBe(
      "https://example.r2.cloudflarestorage.com/linkedin-media/user1/banner.png",
    );
    const putInit = fetchMock.mock.calls[0]?.[1];
    expect((putInit?.headers as Record<string, string>)["Authorization"]).toContain(
      "AWS4-HMAC-SHA256",
    );

    await r2.deleteObject("user1/banner.png");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("initializes and uploads binary images via official LinkedIn Media API and blocks unsafe upload URLs", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            value: {
              uploadUrl: "https://www.linkedin.com/mediaUpload/C5510/abc",
              image: "urn:li:image:C5510AQEB1AGuxQ1NEA",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(new Response("", { status: 201 }));

    const liveMedia = createLiveMediaProvider(fetchMock);
    const init = await liveMedia.initializeUpload({
      endpoint: "https://api.linkedin.com/rest/images?action=initializeUpload",
      ownerUrn: "urn:li:person:123",
      mediaType: "IMAGE",
      fileSizeBytes: 12,
      accessToken: "li-access-tok",
      apiVersion: "202611",
      timeoutMs: 5000,
    });
    expect(init.assetUrn).toBe("urn:li:image:C5510AQEB1AGuxQ1NEA");

    await liveMedia.uploadBinary!({
      uploadUrl: init.uploadUrl,
      accessToken: "li-access-tok",
      contentType: "image/png",
      bytes: new Uint8Array([137, 80, 78, 71]),
      timeoutMs: 5000,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await expect(
      liveMedia.uploadBinary!({
        uploadUrl: "https://127.0.0.1/evil",
        accessToken: "li-access-tok",
        contentType: "image/png",
        bytes: new Uint8Array([137, 80, 78, 71]),
        timeoutMs: 5000,
      }),
    ).rejects.toThrow(/unsafe/i);
  });

  it("sends official content.media.id payload when publishing an image post", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response("", {
        status: 201,
        headers: { "x-restli-id": "urn:li:share:999888", "x-li-uuid": "req-img-1" },
      }),
    );

    const provider = createLinkedInPublishingProvider(fetchMock);
    const intent = buildCanonicalIntent({
      ownerUserId: "u1",
      linkedAccountId: "a1",
      providerSubject: "person-1",
      draftId: "d1",
      draftVersionId: "v1",
      text: "Hello with image",
      visibility: "PUBLIC",
      mediaAssetId: "m1",
    });

    const outcome = await provider.publishTextPost(
      { accessToken: "li-tok", apiVersion: "202611", timeoutMs: 5000 },
      intent,
      {
        providerAssetUrn: "urn:li:image:C5510AQEB1AGuxQ1NEA",
        mediaType: "IMAGE",
        title: "pic.png",
      },
    );

    expect(outcome).toEqual({
      kind: "PUBLISHED",
      providerPostId: "urn:li:share:999888",
      statusCode: 201,
      requestId: "req-img-1",
    });

    const sentBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(sentBody.content).toEqual({
      media: { id: "urn:li:image:C5510AQEB1AGuxQ1NEA" },
    });
  });

  it("handles live media provider error responses and chat ingestion quotas/URLs", async () => {
    const fail401 = createLiveMediaProvider(
      vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("unauth", { status: 401 })),
    );
    await expect(
      fail401.initializeUpload({
        endpoint: "https://api.linkedin.com/rest/images?action=initializeUpload",
        ownerUrn: "urn:li:person:1",
        mediaType: "IMAGE",
        fileSizeBytes: 100,
        accessToken: "tok",
        apiVersion: "202611",
      }),
    ).rejects.toMatchObject({ statusCode: 401, code: "TOKEN_EXPIRED" });

    const badJson = createLiveMediaProvider(
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 })),
    );
    await expect(
      badJson.initializeUpload({
        endpoint: "https://api.linkedin.com/rest/images?action=initializeUpload",
        ownerUrn: "urn:li:person:1",
        mediaType: "IMAGE",
        fileSizeBytes: 100,
        accessToken: "tok",
        apiVersion: "202611",
      }),
    ).rejects.toMatchObject({ statusCode: 502 });

    const failPut = createLiveMediaProvider(
      vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("err", { status: 500 })),
    );
    await expect(
      failPut.uploadBinary!({
        uploadUrl: "https://www.linkedin.com/mediaUpload/1",
        accessToken: "tok",
        contentType: "image/png",
        bytes: new Uint8Array([1, 2]),
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({ statusCode: 502 });

    // Chat ingestion with JPEG from HTTPS sourceUrl + object storage + quota rejection
    const cfg = parseEnv({
      NODE_ENV: "test",
      MAX_MEDIA_ASSETS_PER_USER: "1",
      MAX_MEDIA_STORAGE_BYTES_PER_USER: "10000",
    });
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const putObject = vi.fn(async () => ({ key: "k", url: "https://r2.example/k" }));
    const existingAssets: Array<{ fileSizeBytes: number }> = [];
    const fakePrisma = {
      linkedAccount: {
        findFirst: async () => ({
          id: "acc-1",
          userId: "u-1",
          providerSubject: "person-1",
          status: "CONNECTED",
          credential: null,
        }),
      },
      mediaAsset: {
        findMany: async () => existingAssets,
        create: async ({ data }: { data: Record<string, unknown> }) => {
          existingAssets.push({ fileSizeBytes: data["fileSizeBytes"] as number });
          return {
            id: "m-1",
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
        },
      },
    };

    const mediaSvc = createMediaService({
      prisma: fakePrisma as never,
      config: cfg,
      mediaProvider: {
        isLiveHttpProvider: false,
        initializeUpload: async () => ({
          uploadUrl: "https://mock/upload",
          assetUrn: "urn:li:image:mock-jpg",
        }),
      },
      vault: createCredentialVault({ keyBase64: undefined, keyVersion: 1 }),
      objectStorage: { enabled: true, putObject, deleteObject: async () => {} },
      fetchImpl: vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(jpegBytes, { status: 200 }))
        .mockResolvedValueOnce(new Response("not found", { status: 404 })),
      audit: createAuditService(null),
    });

    const ok = await mediaSvc.ingestFromChat({
      userId: "u-1",
      linkedAccountId: "acc-1",
      mediaType: "IMAGE",
      fileName: "photo.jpg",
      mimeType: "image/jpeg",
      sourceUrl: "https://cdn.example.com/photo.jpg",
    });
    expect(ok.asset.status).toBe("READY");
    expect(putObject).toHaveBeenCalledTimes(1);

    // Second asset hits MAX_MEDIA_ASSETS_PER_USER=1 quota
    await expect(
      mediaSvc.ingestFromChat({
        userId: "u-1",
        linkedAccountId: "acc-1",
        mediaType: "IMAGE",
        fileName: "gif.gif",
        mimeType: "image/gif",
        base64Data: Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]).toString("base64"),
      }),
    ).rejects.toMatchObject({ statusCode: 429, code: "RATE_LIMITED" });

    // Storage byte quota & sourceUrl 404 & PDF magic bytes & live token decryption
    const cfgBytes = parseEnv({
      NODE_ENV: "test",
      MAX_MEDIA_ASSETS_PER_USER: "50",
      MAX_MEDIA_STORAGE_BYTES_PER_USER: "1024",
    });
    const vault = createCredentialVault({
      keyBase64: Buffer.alloc(32, 9).toString("base64"),
      keyVersion: 1,
    });
    const enc = vault.encrypt("live-li-tok", "u-1:acc-1:1");
    const liveSvc = createMediaService({
      prisma: {
        linkedAccount: {
          findFirst: async () => ({
            id: "acc-1",
            userId: "u-1",
            providerSubject: "person-1",
            status: "CONNECTED",
            credential: {
              accessTokenCiphertext: enc.ciphertext,
              accessTokenIv: enc.iv,
              accessTokenTag: enc.tag,
              keyVersion: enc.keyVersion,
            },
          }),
        },
        mediaAsset: {
          findMany: async () => [{ fileSizeBytes: 1020 }],
          create: async ({ data }: { data: Record<string, unknown> }) => ({
            id: "m-2",
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        },
      } as never,
      config: { ...cfgBytes, LINKEDIN_LIVE_PUBLISH_ENABLED: true, NODE_ENV: "development" },
      mediaProvider: {
        isLiveHttpProvider: true,
        initializeUpload: async () => ({
          uploadUrl: "https://www.linkedin.com/mediaUpload/live",
          assetUrn: "urn:li:document:live-pdf",
        }),
        uploadBinary: async () => {},
      },
      vault,
      fetchImpl: vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("err", { status: 404 })),
      audit: createAuditService(null),
    });

    await expect(
      liveSvc.ingestFromChat({
        userId: "u-1",
        linkedAccountId: "acc-1",
        mediaType: "DOCUMENT",
        fileName: "deck.pdf",
        mimeType: "application/pdf",
        sourceUrl: "https://cdn.example.com/missing.pdf",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      liveSvc.ingestFromChat({
        userId: "u-1",
        linkedAccountId: "acc-1",
        mediaType: "DOCUMENT",
        fileName: "deck.pdf",
        mimeType: "application/pdf",
        base64Data: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]).toString(
          "base64",
        ),
      }),
    ).rejects.toMatchObject({ statusCode: 429, code: "RATE_LIMITED" });

    // Live provider with sufficient quota decrypts token and uploads binary
    const liveOkSvc = createMediaService({
      prisma: {
        linkedAccount: {
          findFirst: async () => ({
            id: "acc-1",
            userId: "u-1",
            providerSubject: "person-1",
            status: "CONNECTED",
            credential: {
              accessTokenCiphertext: enc.ciphertext,
              accessTokenIv: enc.iv,
              accessTokenTag: enc.tag,
              keyVersion: enc.keyVersion,
            },
          }),
        },
        mediaAsset: {
          findMany: async () => [],
          create: async ({ data }: { data: Record<string, unknown> }) => ({
            id: "m-3",
            ...data,
            createdAt: new Date(),
            updatedAt: new Date(),
          }),
        },
      } as never,
      config: { ...cfgBytes, LINKEDIN_LIVE_PUBLISH_ENABLED: true, NODE_ENV: "development" },
      mediaProvider: {
        isLiveHttpProvider: true,
        initializeUpload: async () => ({
          uploadUrl: "https://www.linkedin.com/mediaUpload/live",
          assetUrn: "urn:li:document:live-pdf",
        }),
        uploadBinary: async () => {},
      },
      vault,
      audit: createAuditService(null),
    });
    const pdfRes = await liveOkSvc.ingestFromChat({
      userId: "u-1",
      linkedAccountId: "acc-1",
      mediaType: "DOCUMENT",
      fileName: "deck.pdf",
      mimeType: "application/pdf",
      base64Data: Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]).toString("base64"),
    });
    expect(pdfRes.asset.status).toBe("READY");
    expect(pdfRes.postContent.media.title).toBe("deck.pdf");

    await expect(
      liveOkSvc.ingestFromChat({
        userId: "u-1",
        linkedAccountId: "acc-1",
        mediaType: "IMAGE",
        fileName: "empty.png",
        mimeType: "image/png",
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      createLiveMediaProvider().uploadBinary!({
        uploadUrl: "not-a-url",
        accessToken: "tok",
        contentType: "image/png",
        bytes: new Uint8Array([1, 2]),
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
