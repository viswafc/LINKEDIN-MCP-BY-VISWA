import { createHash } from "node:crypto";
import { isIP } from "node:net";
import sharp from "sharp";
import {
  LINKEDIN_MAX_IMAGES_PER_POST,
  type MediaAssetSummaryDto,
  type MediaType,
} from "@linkedin-mcp/shared";
import type { MediaAsset, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { CredentialVault } from "../../security/credentialVault.js";
import type { AuditService } from "../audit/audit.service.js";
import { toPersonAuthorUrn } from "../publishing/canonicalIntent.js";
import type { ObjectStorageAdapter } from "./objectStorage.js";
import { convertPdfToPngPages, isPdfMagicBytes } from "./pdfConverter.js";

const MEDIA_RULES: Record<
  MediaType,
  { allowedMimes: string[]; maxBytes: number; endpoint: string }
> = {
  IMAGE: {
    allowedMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"],
    maxBytes: 10 * 1024 * 1024,
    endpoint: "https://api.linkedin.com/rest/images?action=initializeUpload",
  },
  VIDEO: {
    allowedMimes: ["video/mp4"],
    maxBytes: 200 * 1024 * 1024,
    endpoint: "https://api.linkedin.com/rest/videos?action=initializeUpload",
  },
  DOCUMENT: {
    allowedMimes: ["application/pdf"],
    maxBytes: 100 * 1024 * 1024,
    endpoint: "https://api.linkedin.com/rest/documents?action=initializeUpload",
  },
};

export interface LinkedInMediaProvider {
  readonly isLiveHttpProvider: boolean;
  initializeUpload(input: {
    endpoint: string;
    ownerUrn: string;
    mediaType: MediaType;
    fileSizeBytes: number;
    accessToken?: string;
    apiVersion?: string;
    timeoutMs?: number;
  }): Promise<{ uploadUrl: string; assetUrn: string }>;
  uploadBinary?(input: {
    uploadUrl: string;
    accessToken: string;
    contentType: string;
    bytes: Uint8Array;
    timeoutMs: number;
  }): Promise<void>;
}

function isPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const bare = lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
  const ipType = isIP(bare);
  if (ipType === 4) {
    const [a = 0, b = 0] = bare.split(".").map(Number);
    return (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (ipType === 6) {
    return (
      bare === "::1" ||
      bare === "::" ||
      bare.startsWith("fe80:") ||
      bare.startsWith("fc") ||
      bare.startsWith("fd")
    );
  }
  return false;
}

function detectImageMimeFromBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return "image/gif";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function verifyMagicBytes(mimeType: string, bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  const mime = mimeType.toLowerCase();
  if (
    mime === "image/png" ||
    mime === "image/jpeg" ||
    mime === "image/gif" ||
    mime === "image/webp"
  ) {
    return detectImageMimeFromBytes(bytes) === mime;
  }
  if (mime === "application/pdf") {
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }
  return true;
}

export function createLiveMediaProvider(fetchImpl: typeof fetch = fetch): LinkedInMediaProvider {
  return {
    isLiveHttpProvider: true,

    async initializeUpload(input) {
      if (!input.accessToken || !input.apiVersion) {
        throw new AppError({
          statusCode: 500,
          code: "INTERNAL_ERROR",
          message:
            "LinkedIn access token and API version are required for live media initialization",
        });
      }
      const response = await fetchImpl(input.endpoint, {
        method: "POST",
        redirect: "manual",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "LinkedIn-Version": input.apiVersion,
          "X-Restli-Protocol-Version": "2.0.0",
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          initializeUploadRequest: {
            owner: input.ownerUrn,
            ...(input.mediaType === "VIDEO" ? { fileSizeBytes: input.fileSizeBytes } : {}),
          },
        }),
        signal: AbortSignal.timeout(input.timeoutMs ?? 15_000),
      });

      if (!response.ok) {
        throw new AppError({
          statusCode: response.status === 401 ? 401 : 502,
          code: response.status === 401 ? "TOKEN_EXPIRED" : "INTERNAL_ERROR",
          message: `LinkedIn media initializeUpload failed with HTTP ${response.status}`,
        });
      }

      const json = (await response.json()) as {
        value?: { uploadUrl?: string; image?: string; video?: string; document?: string };
      };
      const uploadUrl = json.value?.uploadUrl;
      const assetUrn = json.value?.image ?? json.value?.video ?? json.value?.document;
      if (!uploadUrl || !assetUrn) {
        throw new AppError({
          statusCode: 502,
          code: "INTERNAL_ERROR",
          message: "LinkedIn initializeUpload response missing uploadUrl or asset URN",
        });
      }
      return { uploadUrl, assetUrn };
    },

    async uploadBinary(input) {
      let parsed: URL;
      try {
        parsed = new URL(input.uploadUrl);
      } catch {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Invalid LinkedIn media upload URL",
        });
      }
      if (parsed.protocol !== "https:" || isPrivateHost(parsed.hostname)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Refusing unsafe LinkedIn upload URL",
        });
      }

      const response = await fetchImpl(parsed.toString(), {
        method: "PUT",
        redirect: "manual",
        headers: {
          Authorization: `Bearer ${input.accessToken}`,
          "Content-Type": input.contentType,
        },
        body: Buffer.from(input.bytes),
        signal: AbortSignal.timeout(input.timeoutMs),
      });
      if (!response.ok) {
        throw new AppError({
          statusCode: 502,
          code: "INTERNAL_ERROR",
          message: `LinkedIn binary media upload failed with HTTP ${response.status}`,
        });
      }
    },
  };
}

function toMediaDto(m: MediaAsset): MediaAssetSummaryDto {
  return {
    id: m.id,
    ownerUserId: m.ownerUserId,
    linkedAccountId: m.linkedAccountId,
    mediaType: m.mediaType,
    mimeType: m.mimeType,
    fileName: m.fileName,
    fileSizeBytes: m.fileSizeBytes,
    sha256: m.sha256,
    providerAssetUrn: m.providerAssetUrn,
    status: m.status,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export function buildPostMediaAttachment(asset: {
  mediaType: MediaType;
  providerAssetUrn: string;
  fileName: string;
}) {
  return {
    media: {
      id: asset.providerAssetUrn,
      ...(asset.mediaType !== "IMAGE" ? { title: asset.fileName } : {}),
    },
  };
}

export function createMediaService(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  mediaProvider: LinkedInMediaProvider;
  vault?: CredentialVault;
  objectStorage?: ObjectStorageAdapter;
  fetchImpl?: typeof fetch;
  audit: AuditService;
}) {
  const { prisma, config, mediaProvider, vault, objectStorage, fetchImpl = fetch, audit } = deps;

  async function fetchSourceBytes(input: {
    base64Data?: string;
    sourceUrl?: string;
  }): Promise<Uint8Array> {
    if (input.base64Data) {
      const cleaned = input.base64Data.replace(/^data:[^;]+;base64,/i, "");
      return Buffer.from(cleaned, "base64");
    }
    if (!input.sourceUrl) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Either base64Data or sourceUrl must be provided",
      });
    }
    let currentUrl: URL;
    try {
      currentUrl = new URL(input.sourceUrl);
    } catch {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Invalid sourceUrl format",
      });
    }
    let fetched: Response | null = null;
    for (let hop = 0; hop < 3; hop++) {
      if (currentUrl.protocol !== "https:" || isPrivateHost(currentUrl.hostname)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "sourceUrl must be a public HTTPS URL",
        });
      }
      const resp = await fetchImpl(currentUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(config.LINKEDIN_PUBLISH_TIMEOUT_MS),
      });
      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get("location");
        if (!location) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: `Failed to fetch media from sourceUrl (HTTP ${resp.status})`,
          });
        }
        currentUrl = new URL(location, currentUrl);
        continue;
      }
      fetched = resp;
      break;
    }
    if (!fetched || !fetched.ok) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: `Failed to fetch media from sourceUrl (HTTP ${fetched?.status ?? "redirect_limit"})`,
      });
    }
    return new Uint8Array(await fetched.arrayBuffer());
  }

  async function persistAndUploadPreparedMedia(
    db: PrismaClient,
    params: {
      userId: string;
      linkedAccountId: string;
      mediaType: MediaType;
      mime: string;
      fileName: string;
      bytes: Uint8Array;
      skipQuotaCheck?: boolean;
      correlationId?: string;
    },
  ): Promise<{
    asset: MediaAssetSummaryDto;
    postContent: ReturnType<typeof buildPostMediaAttachment>;
    storedObjectKey: string | null;
  }> {
    if (
      mediaProvider.isLiveHttpProvider &&
      (!config.LINKEDIN_LIVE_PUBLISH_ENABLED || config.NODE_ENV === "test")
    ) {
      throw new AppError({
        statusCode: 403,
        code: "CAPABILITY_UNAVAILABLE",
        message: "Live LinkedIn media upload is disabled by configuration",
      });
    }

    const account = await db.linkedAccount.findFirst({
      where: { id: params.linkedAccountId, userId: params.userId },
      include: { credential: true },
    });
    if (!account) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "LinkedIn account not found",
      });
    }
    if (account.status !== "CONNECTED") {
      throw new AppError({
        statusCode: 409,
        code: "INVALID_STATE",
        message: "LinkedIn account is not connected",
      });
    }

    if (!params.skipQuotaCheck) {
      await enforceUserMediaQuota(db, params.userId, params.bytes.byteLength);
    }

    const sha256 = createHash("sha256").update(params.bytes).digest("hex");
    const accessToken = decryptAccountToken(params.userId, account);

    let storedObjectKey: string | null = null;
    if (objectStorage?.enabled) {
      const key = `${params.userId}/${sha256}-${params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      await objectStorage.putObject({ key, contentType: params.mime, body: params.bytes });
      storedObjectKey = key;
    }

    const initRes = await mediaProvider.initializeUpload({
      endpoint: MEDIA_RULES[params.mediaType].endpoint,
      ownerUrn: toPersonAuthorUrn(account.providerSubject),
      mediaType: params.mediaType,
      fileSizeBytes: params.bytes.byteLength,
      ...(accessToken ? { accessToken } : {}),
      apiVersion: config.LINKEDIN_API_VERSION,
      timeoutMs: config.LINKEDIN_PUBLISH_TIMEOUT_MS,
    });

    if (mediaProvider.uploadBinary && accessToken) {
      await mediaProvider.uploadBinary({
        uploadUrl: initRes.uploadUrl,
        accessToken,
        contentType: params.mime,
        bytes: params.bytes,
        timeoutMs: config.LINKEDIN_PUBLISH_TIMEOUT_MS,
      });
    }

    const created = await db.mediaAsset.create({
      data: {
        ownerUserId: params.userId,
        linkedAccountId: account.id,
        mediaType: params.mediaType,
        mimeType: params.mime,
        fileName: params.fileName,
        fileSizeBytes: params.bytes.byteLength,
        sha256,
        providerAssetUrn: initRes.assetUrn,
        status: "READY",
      },
    });

    await audit.record({
      userId: params.userId,
      eventType: "MEDIA_COMPLETED",
      actorType: "USER",
      targetResourceType: "media_asset",
      targetResourceId: created.id,
      ...(params.correlationId ? { correlationId: params.correlationId } : {}),
      outcome: "SUCCESS",
      metadata: { mediaType: created.mediaType, via: "chat_ingest", storedObjectKey },
    });

    return {
      asset: toMediaDto(created),
      postContent: buildPostMediaAttachment({
        mediaType: created.mediaType,
        providerAssetUrn: initRes.assetUrn,
        fileName: created.fileName,
      }),
      storedObjectKey,
    };
  }

  async function enforceUserMediaQuota(db: PrismaClient, userId: string, incomingBytes: number) {
    const existing = await db.mediaAsset.findMany({
      where: { ownerUserId: userId },
      select: { fileSizeBytes: true },
    });
    if (existing.length >= config.MAX_MEDIA_ASSETS_PER_USER) {
      throw new AppError({
        statusCode: 429,
        code: "RATE_LIMITED",
        message: `Media asset quota reached (${config.MAX_MEDIA_ASSETS_PER_USER} assets max per user)`,
      });
    }
    const usedBytes = existing.reduce((sum, item) => sum + item.fileSizeBytes, 0);
    if (usedBytes + incomingBytes > config.MAX_MEDIA_STORAGE_BYTES_PER_USER) {
      throw new AppError({
        statusCode: 429,
        code: "RATE_LIMITED",
        message: `Media storage quota exceeded (${config.MAX_MEDIA_STORAGE_BYTES_PER_USER} bytes max per user)`,
      });
    }
  }

  function decryptAccountToken(
    userId: string,
    account: {
      id: string;
      credential: {
        accessTokenCiphertext: Uint8Array;
        accessTokenIv: Uint8Array;
        accessTokenTag: Uint8Array;
        keyVersion: number;
      } | null;
    },
  ): string | undefined {
    if (!mediaProvider.isLiveHttpProvider) return undefined;
    if (!vault || !account.credential) {
      throw new AppError({
        statusCode: 409,
        code: "INVALID_STATE",
        message: "LinkedIn credential is unavailable for live media upload",
      });
    }
    const aad = `${userId}:${account.id}:${account.credential.keyVersion}`;
    return vault.decrypt(
      {
        ciphertext: Buffer.from(account.credential.accessTokenCiphertext),
        iv: Buffer.from(account.credential.accessTokenIv),
        tag: Buffer.from(account.credential.accessTokenTag),
        keyVersion: account.credential.keyVersion,
      },
      aad,
    );
  }

  function requireDb(): PrismaClient {
    if (!prisma) {
      throw new AppError({
        statusCode: 503,
        code: "DATABASE_UNAVAILABLE",
        message: "Database is not configured",
      });
    }
    return prisma;
  }

  return {
    async initializeMediaUpload(input: {
      userId: string;
      linkedAccountId: string;
      mediaType: MediaType;
      mimeType: string;
      fileName: string;
      fileSizeBytes: number;
      sha256: string;
      correlationId?: string;
    }): Promise<{ asset: MediaAssetSummaryDto; uploadUrl: string }> {
      const db = requireDb();
      const rule = MEDIA_RULES[input.mediaType];
      if (!rule.allowedMimes.includes(input.mimeType.toLowerCase())) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `Unsupported MIME type ${input.mimeType} for ${input.mediaType}`,
        });
      }
      if (input.fileSizeBytes > rule.maxBytes) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `File exceeds maximum size of ${rule.maxBytes} bytes for ${input.mediaType}`,
        });
      }
      if (
        mediaProvider.isLiveHttpProvider &&
        (!config.LINKEDIN_LIVE_PUBLISH_ENABLED || config.NODE_ENV === "test")
      ) {
        throw new AppError({
          statusCode: 403,
          code: "CAPABILITY_UNAVAILABLE",
          message: "Live LinkedIn media upload is disabled by configuration",
        });
      }

      const account = await db.linkedAccount.findFirst({
        where: { id: input.linkedAccountId, userId: input.userId },
        include: { credential: true },
      });
      if (!account) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "LinkedIn account not found",
        });
      }
      if (account.status !== "CONNECTED") {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "LinkedIn account is not connected",
        });
      }

      await enforceUserMediaQuota(db, input.userId, input.fileSizeBytes);
      const accessToken = decryptAccountToken(input.userId, account);

      const initRes = await mediaProvider.initializeUpload({
        endpoint: rule.endpoint,
        ownerUrn: toPersonAuthorUrn(account.providerSubject),
        mediaType: input.mediaType,
        fileSizeBytes: input.fileSizeBytes,
        ...(accessToken ? { accessToken } : {}),
        apiVersion: config.LINKEDIN_API_VERSION,
        timeoutMs: config.LINKEDIN_PUBLISH_TIMEOUT_MS,
      });

      const created = await db.mediaAsset.create({
        data: {
          ownerUserId: input.userId,
          linkedAccountId: account.id,
          mediaType: input.mediaType,
          mimeType: input.mimeType.toLowerCase(),
          fileName: input.fileName,
          fileSizeBytes: input.fileSizeBytes,
          sha256: input.sha256.toLowerCase(),
          providerAssetUrn: initRes.assetUrn,
          status: "INITIALIZED",
        },
      });

      await audit.record({
        userId: input.userId,
        eventType: "MEDIA_INITIALIZED",
        actorType: "USER",
        targetResourceType: "media_asset",
        targetResourceId: created.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { mediaType: created.mediaType },
      });

      return { asset: toMediaDto(created), uploadUrl: initRes.uploadUrl };
    },

    async completeMediaUpload(input: {
      userId: string;
      mediaId: string;
      correlationId?: string;
    }): Promise<{
      asset: MediaAssetSummaryDto;
      postContent: ReturnType<typeof buildPostMediaAttachment>;
    }> {
      const db = requireDb();
      const existing = await db.mediaAsset.findFirst({
        where: { id: input.mediaId, ownerUserId: input.userId },
      });
      if (!existing || !existing.providerAssetUrn) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Media asset not found",
        });
      }

      const updated = await db.mediaAsset.update({
        where: { id: existing.id },
        data: { status: "READY" },
      });

      await audit.record({
        userId: input.userId,
        eventType: "MEDIA_COMPLETED",
        actorType: "USER",
        targetResourceType: "media_asset",
        targetResourceId: updated.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
      });

      return {
        asset: toMediaDto(updated),
        postContent: buildPostMediaAttachment({
          mediaType: updated.mediaType,
          providerAssetUrn: updated.providerAssetUrn!,
          fileName: updated.fileName,
        }),
      };
    },

    async ingestFromChat(input: {
      userId: string;
      linkedAccountId: string;
      mediaType: MediaType;
      fileName: string;
      mimeType: string;
      base64Data?: string;
      sourceUrl?: string;
      correlationId?: string;
    }): Promise<{
      asset: MediaAssetSummaryDto;
      postContent: ReturnType<typeof buildPostMediaAttachment>;
      storedObjectKey: string | null;
    }> {
      const db = requireDb();
      const rule = MEDIA_RULES[input.mediaType];
      let mime = input.mimeType.toLowerCase();
      let fileName = input.fileName;
      if (!rule.allowedMimes.includes(mime)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `Unsupported MIME type ${input.mimeType} for ${input.mediaType}`,
        });
      }

      let bytes = await fetchSourceBytes(input);
      if (bytes.byteLength === 0 || bytes.byteLength > rule.maxBytes) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `Media payload size (${bytes.byteLength} bytes) is outside allowed bounds (1..${rule.maxBytes})`,
        });
      }

      if (input.mediaType === "IMAGE") {
        const detectedMime = detectImageMimeFromBytes(bytes);
        if (detectedMime && rule.allowedMimes.includes(detectedMime)) {
          mime = detectedMime;
        }
      }
      if (!verifyMagicBytes(mime, bytes)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: `File magic bytes do not match declared MIME type ${mime}`,
        });
      }

      if (mime === "image/webp") {
        const converted = await sharp(bytes).png().toBuffer();
        bytes = new Uint8Array(converted);
        mime = "image/png";
        fileName = fileName.replace(/\.webp$/i, "") + ".png";
      }

      return persistAndUploadPreparedMedia(db, {
        userId: input.userId,
        linkedAccountId: input.linkedAccountId,
        mediaType: input.mediaType,
        mime,
        fileName,
        bytes,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      });
    },

    /**
     * Ingests multiple chat attachments (PNG/JPEG/GIF/WebP and optional PDF-to-PNG conversion)
     * in exact order using bounded concurrency, rolling back newly created assets on failure.
     */
    async ingestFromChatBatch(input: {
      userId: string;
      linkedAccountId: string;
      items: Array<{
        fileName: string;
        mimeType: string;
        base64Data?: string;
        sourceUrl?: string;
        altText?: string | null;
        convertPdfToImages?: boolean;
      }>;
      maxImages?: number;
      correlationId?: string;
    }): Promise<{
      assets: Array<{
        asset: MediaAssetSummaryDto;
        altText: string | null;
        storedObjectKey: string | null;
      }>;
      pdfPagesConverted: number;
    }> {
      const db = requireDb();
      const maxImages = Math.min(
        input.maxImages ?? LINKEDIN_MAX_IMAGES_PER_POST,
        LINKEDIN_MAX_IMAGES_PER_POST,
      );
      if (input.items.length === 0) {
        return { assets: [], pdfPagesConverted: 0 };
      }

      const preparedImages: Array<{
        fileName: string;
        mime: string;
        bytes: Uint8Array;
        altText: string | null;
      }> = [];
      let pdfPagesConverted = 0;

      for (const item of input.items) {
        const rawBytes = await fetchSourceBytes(item);
        const declaredMime = item.mimeType.toLowerCase();
        const isPdf = declaredMime === "application/pdf" || isPdfMagicBytes(rawBytes);
        if (isPdf) {
          if (item.convertPdfToImages === false) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: "PDF multi-image conversion requires convertPdfToImages to be enabled.",
            });
          }
          const remainingSlots = maxImages - preparedImages.length;
          if (remainingSlots <= 0) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: `Total images exceed LinkedIn limit of ${maxImages} images per post.`,
            });
          }
          const pages = await convertPdfToPngPages({
            bytes: rawBytes,
            fileName: item.fileName,
            maxPages: remainingSlots,
          });
          pdfPagesConverted += pages.length;
          for (const page of pages) {
            preparedImages.push({
              fileName: page.fileName,
              mime: page.mimeType,
              bytes: page.bytes,
              altText: item.altText ? `${item.altText} (Page ${page.pageNumber})` : null,
            });
          }
          continue;
        }

        const rule = MEDIA_RULES.IMAGE;
        if (!rule.allowedMimes.includes(declaredMime)) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: `Unsupported MIME type ${item.mimeType} for image attachment ${item.fileName}`,
          });
        }
        if (rawBytes.byteLength === 0 || rawBytes.byteLength > rule.maxBytes) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: `Image ${item.fileName} size (${rawBytes.byteLength} bytes) exceeds allowed bounds (1..${rule.maxBytes})`,
          });
        }
        let mime = detectImageMimeFromBytes(rawBytes) ?? declaredMime;
        if (!rule.allowedMimes.includes(mime)) mime = declaredMime;
        if (!verifyMagicBytes(mime, rawBytes)) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: `File magic bytes for ${item.fileName} do not match declared MIME type ${mime}`,
          });
        }
        let bytes = rawBytes;
        let fileName = item.fileName;
        if (mime === "image/webp") {
          bytes = new Uint8Array(await sharp(rawBytes).png().toBuffer());
          mime = "image/png";
          fileName = fileName.replace(/\.webp$/i, "") + ".png";
        }
        preparedImages.push({
          fileName,
          mime,
          bytes,
          altText: item.altText ?? null,
        });
        if (preparedImages.length > maxImages) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: `Total images (${preparedImages.length}) exceed LinkedIn limit of ${maxImages} images per post.`,
          });
        }
      }

      const totalBatchBytes = preparedImages.reduce((sum, img) => sum + img.bytes.byteLength, 0);
      await enforceUserMediaQuota(db, input.userId, totalBatchBytes);

      const results = new Array<{
        asset: MediaAssetSummaryDto;
        altText: string | null;
        storedObjectKey: string | null;
      }>(preparedImages.length);
      const createdKeys: Array<{ id: string; storedObjectKey: string | null }> = [];
      const concurrency = 3;
      let cursor = 0;

      try {
        const workers = Array.from(
          { length: Math.min(concurrency, preparedImages.length) },
          async () => {
            while (cursor < preparedImages.length) {
              const idx = cursor++;
              const img = preparedImages[idx]!;
              const uploaded = await persistAndUploadPreparedMedia(db, {
                userId: input.userId,
                linkedAccountId: input.linkedAccountId,
                mediaType: "IMAGE",
                mime: img.mime,
                fileName: img.fileName,
                bytes: img.bytes,
                skipQuotaCheck: true,
                ...(input.correlationId ? { correlationId: input.correlationId } : {}),
              });
              createdKeys.push({
                id: uploaded.asset.id,
                storedObjectKey: uploaded.storedObjectKey,
              });
              results[idx] = {
                asset: uploaded.asset,
                altText: img.altText,
                storedObjectKey: uploaded.storedObjectKey,
              };
            }
          },
        );
        await Promise.all(workers);
      } catch (err) {
        if (createdKeys.length > 0) {
          await db.mediaAsset
            .deleteMany({
              where: { id: { in: createdKeys.map((c) => c.id) }, ownerUserId: input.userId },
            })
            .catch(() => undefined);
        }
        throw err;
      }

      return { assets: results, pdfPagesConverted };
    },

    async deleteMediaAsset(userId: string, mediaId: string): Promise<void> {
      const db = requireDb();
      const deleted = await db.mediaAsset.deleteMany({
        where: { id: mediaId, ownerUserId: userId },
      });
      if (deleted.count === 0) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Media asset not found",
        });
      }
    },

    async listMedia(userId: string): Promise<MediaAssetSummaryDto[]> {
      const db = requireDb();
      const rows = await db.mediaAsset.findMany({
        where: { ownerUserId: userId },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: 50,
      });
      return rows.map(toMediaDto);
    },

    /** Cleans up abandoned INITIALIZED media uploads never completed within retention window. */
    async cleanupAbandonedMedia(
      olderThanMs = 24 * 60 * 60_000,
      asOf = new Date(),
    ): Promise<number> {
      if (!prisma) return 0;
      const cutoff = new Date(asOf.getTime() - olderThanMs);
      const deleted = await prisma.mediaAsset.deleteMany({
        where: { status: "INITIALIZED", createdAt: { lt: cutoff } },
      });
      return deleted.count;
    },
  };
}

export type MediaService = ReturnType<typeof createMediaService>;
