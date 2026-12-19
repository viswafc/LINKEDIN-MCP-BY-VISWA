import type { PreviewResponseDto } from "@linkedin-mcp/shared";
import type { PrismaClient } from "@prisma/client";
import { AppError } from "../../core/errors.js";
import type { AuditService } from "../audit/audit.service.js";
import { validatePostContent } from "../publishing/contentValidator.js";

export function createPreviewService(deps: { prisma: PrismaClient | null; audit: AuditService }) {
  const { prisma, audit } = deps;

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
    async generatePreview(input: {
      userId: string;
      draftId: string;
      versionId?: string;
      correlationId?: string;
    }): Promise<PreviewResponseDto> {
      const db = requireDb();
      const draft = await db.postDraft.findFirst({
        where: { id: input.draftId, ownerUserId: input.userId },
        include: {
          linkedAccount: {
            include: { credential: { select: { status: true } } },
          },
          versions: {
            ...(input.versionId ? { where: { id: input.versionId } } : {}),
            orderBy: { versionNumber: "desc" },
            take: 1,
            include: {
              mediaAsset: true,
              mediaItems: {
                orderBy: { position: "asc" },
                include: { mediaAsset: true },
              },
            },
          },
        },
      });

      if (!draft || draft.versions.length === 0) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Draft or draft version not found",
        });
      }

      const version = draft.versions[0]!;
      const account = draft.linkedAccount;
      const validation = validatePostContent({
        text: version.text,
        visibility: version.visibility,
        account: {
          status: account.status,
          grantedScopes: account.grantedScopes,
          tokenExpiresAt: account.tokenExpiresAt,
          credentialStatus: account.credential?.status ?? null,
        },
      });

      const resolvedMediaItems =
        version.mediaItems && version.mediaItems.length > 0
          ? version.mediaItems
          : version.mediaAsset
            ? [
                {
                  id: undefined,
                  mediaAssetId: version.mediaAsset.id,
                  position: 0,
                  altText: null,
                  mediaAsset: version.mediaAsset,
                },
              ]
            : [];

      for (const item of resolvedMediaItems) {
        if (item.mediaAsset && item.mediaAsset.status !== "READY") {
          validation.warnings.push(
            `Attached media asset "${item.mediaAsset.fileName}" is in status ${item.mediaAsset.status} and must complete upload before live publication.`,
          );
        }
      }

      await audit.record({
        userId: input.userId,
        eventType: "PREVIEW_GENERATED",
        actorType: "USER",
        targetResourceType: "post_draft",
        targetResourceId: draft.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { draftVersionId: version.id, valid: validation.valid },
      });

      return {
        draftId: draft.id,
        draftVersionId: version.id,
        versionNumber: version.versionNumber,
        text: version.text,
        visibility: version.visibility,
        characterCount: validation.characterCount,
        contentHash: version.contentHash,
        destinationAccount: {
          id: account.id,
          displayName: account.displayName,
          status: account.status,
          grantedScopes: account.grantedScopes,
        },
        requiredPermissions: ["w_member_social"],
        mediaAsset: version.mediaAsset
          ? {
              id: version.mediaAsset.id,
              ownerUserId: version.mediaAsset.ownerUserId,
              linkedAccountId: version.mediaAsset.linkedAccountId,
              mediaType: version.mediaAsset.mediaType,
              mimeType: version.mediaAsset.mimeType,
              fileName: version.mediaAsset.fileName,
              fileSizeBytes: version.mediaAsset.fileSizeBytes,
              sha256: version.mediaAsset.sha256,
              providerAssetUrn: version.mediaAsset.providerAssetUrn,
              status: version.mediaAsset.status,
              createdAt: version.mediaAsset.createdAt.toISOString(),
              updatedAt: version.mediaAsset.updatedAt.toISOString(),
            }
          : null,
        mediaAssets: resolvedMediaItems.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          mediaAssetId: item.mediaAssetId,
          position: item.position,
          altText: item.altText ?? null,
          mediaAsset: item.mediaAsset
            ? {
                id: item.mediaAsset.id,
                ownerUserId: item.mediaAsset.ownerUserId,
                linkedAccountId: item.mediaAsset.linkedAccountId,
                mediaType: item.mediaAsset.mediaType,
                mimeType: item.mediaAsset.mimeType,
                fileName: item.mediaAsset.fileName,
                fileSizeBytes: item.mediaAsset.fileSizeBytes,
                sha256: item.mediaAsset.sha256,
                providerAssetUrn: item.mediaAsset.providerAssetUrn,
                status: item.mediaAsset.status,
                createdAt: item.mediaAsset.createdAt.toISOString(),
                updatedAt: item.mediaAsset.updatedAt.toISOString(),
              }
            : null,
        })),
        validation,
        published: false,
        createdAt: new Date().toISOString(),
      };
    },
  };
}

export type PreviewService = ReturnType<typeof createPreviewService>;
