import type { MediaAssetSummaryDto, MediaType } from "@linkedin-mcp/shared";
import type { MediaAsset, PrismaClient } from "@prisma/client";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { AuditService } from "../audit/audit.service.js";
import { toPersonAuthorUrn } from "../publishing/canonicalIntent.js";

const MEDIA_RULES: Record<
  MediaType,
  { allowedMimes: string[]; maxBytes: number; endpoint: string }
> = {
  IMAGE: {
    allowedMimes: ["image/jpeg", "image/png", "image/gif"],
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
  }): Promise<{ uploadUrl: string; assetUrn: string }>;
}

export function createLiveMediaProvider(): LinkedInMediaProvider {
  return {
    isLiveHttpProvider: true,
    async initializeUpload() {
      throw new AppError({
        statusCode: 501,
        code: "CAPABILITY_UNAVAILABLE",
        message: "Live LinkedIn media upload requires separate owner authorization",
      });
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
  audit: AuditService;
}) {
  const { prisma, config, mediaProvider, audit } = deps;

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

      const initRes = await mediaProvider.initializeUpload({
        endpoint: rule.endpoint,
        ownerUrn: toPersonAuthorUrn(account.providerSubject),
        mediaType: input.mediaType,
        fileSizeBytes: input.fileSizeBytes,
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
