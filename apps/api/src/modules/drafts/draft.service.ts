import type { DraftSummaryDto, DraftVersionDto, PostVisibility } from "@linkedin-mcp/shared";
import type { PostDraft, PostDraftVersion, PrismaClient } from "@prisma/client";
import { AppError } from "../../core/errors.js";
import type { AuditService } from "../audit/audit.service.js";
import { computeContentHash } from "../publishing/canonicalIntent.js";

function toVersionDto(v: PostDraftVersion): DraftVersionDto {
  return {
    id: v.id,
    draftId: v.draftId,
    versionNumber: v.versionNumber,
    text: v.text,
    visibility: v.visibility,
    mediaAssetId: v.mediaAssetId ?? null,
    contentHash: v.contentHash,
    createdByUserId: v.createdByUserId,
    createdAt: v.createdAt.toISOString(),
  };
}

function toDraftSummary(
  draft: PostDraft & { versions?: PostDraftVersion[] },
  currentVersion: PostDraftVersion | null,
): DraftSummaryDto {
  return {
    id: draft.id,
    ownerUserId: draft.ownerUserId,
    linkedAccountId: draft.linkedAccountId,
    currentVersionId: draft.currentVersionId,
    versionCount: draft.versionCount,
    status: draft.status,
    currentVersion: currentVersion ? toVersionDto(currentVersion) : null,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    archivedAt: draft.archivedAt?.toISOString() ?? null,
  };
}

export function createDraftService(deps: { prisma: PrismaClient | null; audit: AuditService }) {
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

  async function verifyOwnedAccount(db: PrismaClient, userId: string, linkedAccountId: string) {
    const account = await db.linkedAccount.findFirst({
      where: { id: linkedAccountId, userId },
    });
    if (!account) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "LinkedIn account not found",
      });
    }
    return account;
  }

  async function verifyOwnedMediaAsset(
    db: PrismaClient,
    userId: string,
    linkedAccountId: string,
    mediaAssetId: string,
  ) {
    const asset = await db.mediaAsset.findFirst({
      where: { id: mediaAssetId, ownerUserId: userId, linkedAccountId },
    });
    if (!asset) {
      throw new AppError({
        statusCode: 404,
        code: "NOT_FOUND",
        message: "Media asset not found for this LinkedIn account",
      });
    }
    return asset;
  }

  return {
    async createDraft(input: {
      userId: string;
      linkedAccountId: string;
      text: string;
      visibility: PostVisibility;
      mediaAssetId?: string | null;
      correlationId?: string;
    }): Promise<DraftSummaryDto> {
      const db = requireDb();
      await verifyOwnedAccount(db, input.userId, input.linkedAccountId);
      if (input.mediaAssetId) {
        await verifyOwnedMediaAsset(db, input.userId, input.linkedAccountId, input.mediaAssetId);
      }

      const contentHash = computeContentHash(input.text, input.visibility, input.mediaAssetId);
      const { draft, version } = await db.$transaction(async (tx) => {
        const createdDraft = await tx.postDraft.create({
          data: {
            ownerUserId: input.userId,
            linkedAccountId: input.linkedAccountId,
            versionCount: 1,
            status: "ACTIVE",
          },
        });
        const createdVersion = await tx.postDraftVersion.create({
          data: {
            draftId: createdDraft.id,
            versionNumber: 1,
            text: input.text,
            visibility: input.visibility,
            mediaAssetId: input.mediaAssetId ?? null,
            contentHash,
            createdByUserId: input.userId,
          },
        });
        const updatedDraft = await tx.postDraft.update({
          where: { id: createdDraft.id },
          data: { currentVersionId: createdVersion.id },
        });
        return { draft: updatedDraft, version: createdVersion };
      });

      await audit.record({
        userId: input.userId,
        eventType: "DRAFT_CREATED",
        actorType: "USER",
        targetResourceType: "post_draft",
        targetResourceId: draft.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { versionNumber: 1 },
      });

      return toDraftSummary(draft, version);
    },

    async listDrafts(
      userId: string,
      options: { status?: "ACTIVE" | "ARCHIVED"; limit?: number; offset?: number } = {},
    ): Promise<DraftSummaryDto[]> {
      const db = requireDb();
      const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
      const offset = Math.max(options.offset ?? 0, 0);

      const drafts = await db.postDraft.findMany({
        where: {
          ownerUserId: userId,
          ...(options.status ? { status: options.status } : {}),
        },
        include: {
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        take: limit,
        skip: offset,
      });

      return drafts.map((d) => toDraftSummary(d, d.versions[0] ?? null));
    },

    async getDraft(userId: string, draftId: string): Promise<DraftSummaryDto> {
      const db = requireDb();
      const draft = await db.postDraft.findFirst({
        where: { id: draftId, ownerUserId: userId },
        include: {
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
          },
        },
      });
      if (!draft) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Draft not found",
        });
      }
      return toDraftSummary(draft, draft.versions[0] ?? null);
    },

    async listVersions(userId: string, draftId: string): Promise<DraftVersionDto[]> {
      const db = requireDb();
      const draft = await db.postDraft.findFirst({
        where: { id: draftId, ownerUserId: userId },
      });
      if (!draft) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Draft not found" });
      }
      const versions = await db.postDraftVersion.findMany({
        where: { draftId: draft.id },
        orderBy: { versionNumber: "desc" },
      });
      return versions.map(toVersionDto);
    },

    async getVersion(userId: string, draftId: string, versionId: string): Promise<DraftVersionDto> {
      const db = requireDb();
      const version = await db.postDraftVersion.findFirst({
        where: {
          id: versionId,
          draftId,
          draft: { ownerUserId: userId },
        },
      });
      if (!version) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Draft version not found",
        });
      }
      return toVersionDto(version);
    },

    async updateDraft(input: {
      userId: string;
      draftId: string;
      linkedAccountId?: string;
      text?: string;
      visibility?: PostVisibility;
      mediaAssetId?: string | null;
      expectedVersionCount: number;
      correlationId?: string;
    }): Promise<DraftSummaryDto> {
      const db = requireDb();
      const existing = await db.postDraft.findFirst({
        where: { id: input.draftId, ownerUserId: input.userId },
        include: { versions: { orderBy: { versionNumber: "desc" }, take: 1 } },
      });
      if (!existing) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Draft not found" });
      }
      if (existing.status === "ARCHIVED") {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "Archived drafts cannot be edited",
        });
      }

      const nextAccountId = input.linkedAccountId ?? existing.linkedAccountId;
      if (input.linkedAccountId) {
        await verifyOwnedAccount(db, input.userId, input.linkedAccountId);
      }

      const prevVersion = existing.versions[0];
      const nextText = input.text ?? prevVersion?.text ?? "";
      const nextVisibility = input.visibility ?? prevVersion?.visibility ?? "PUBLIC";
      const nextMediaAssetId =
        input.mediaAssetId !== undefined ? input.mediaAssetId : (prevVersion?.mediaAssetId ?? null);
      if (nextMediaAssetId) {
        await verifyOwnedMediaAsset(db, input.userId, nextAccountId, nextMediaAssetId);
      }
      const nextVersionNum = input.expectedVersionCount + 1;
      const contentHash = computeContentHash(nextText, nextVisibility, nextMediaAssetId);
      const now = new Date();

      const { draft, version, revokedCount } = await db.$transaction(async (tx) => {
        const lock = await tx.postDraft.updateMany({
          where: {
            id: existing.id,
            ownerUserId: input.userId,
            versionCount: input.expectedVersionCount,
            status: "ACTIVE",
          },
          data: {
            linkedAccountId: nextAccountId,
            versionCount: nextVersionNum,
          },
        });
        if (lock.count !== 1) {
          throw new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message: "Draft was modified concurrently; reload and retry",
          });
        }

        const createdVersion = await tx.postDraftVersion.create({
          data: {
            draftId: existing.id,
            versionNumber: nextVersionNum,
            text: nextText,
            visibility: nextVisibility,
            mediaAssetId: nextMediaAssetId,
            contentHash,
            createdByUserId: input.userId,
          },
        });

        const updatedDraft = await tx.postDraft.update({
          where: { id: existing.id },
          data: { currentVersionId: createdVersion.id },
        });

        const revoked = await tx.publicationApproval.updateMany({
          where: { draftId: existing.id, status: "PENDING" },
          data: { status: "REVOKED", revokedAt: now },
        });

        await tx.scheduledPublication.updateMany({
          where: { draftId: existing.id, status: "SCHEDULED" },
          data: { status: "CANCELLED", cancelledAt: now },
        });

        return { draft: updatedDraft, version: createdVersion, revokedCount: revoked.count };
      });

      await audit.record({
        userId: input.userId,
        eventType: "DRAFT_UPDATED",
        actorType: "USER",
        targetResourceType: "post_draft",
        targetResourceId: draft.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { versionNumber: nextVersionNum, invalidatedApprovals: revokedCount },
      });

      return toDraftSummary(draft, version);
    },

    async restoreVersion(input: {
      userId: string;
      draftId: string;
      versionId: string;
      expectedVersionCount: number;
      correlationId?: string;
    }): Promise<DraftSummaryDto> {
      const db = requireDb();
      const target = await db.postDraftVersion.findFirst({
        where: {
          id: input.versionId,
          draftId: input.draftId,
          draft: { ownerUserId: input.userId },
        },
      });
      if (!target) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Draft version not found",
        });
      }
      return this.updateDraft({
        userId: input.userId,
        draftId: input.draftId,
        text: target.text,
        visibility: target.visibility,
        mediaAssetId: target.mediaAssetId ?? null,
        expectedVersionCount: input.expectedVersionCount,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      });
    },

    async archiveOrDeleteDraft(input: {
      userId: string;
      draftId: string;
      archiveOnly?: boolean;
      correlationId?: string;
    }): Promise<{ status: "ARCHIVED" | "DELETED" }> {
      const db = requireDb();
      const draft = await db.postDraft.findFirst({
        where: { id: input.draftId, ownerUserId: input.userId },
        include: { _count: { select: { publications: true } } },
      });
      if (!draft) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "Draft not found" });
      }

      if (input.archiveOnly || draft._count.publications > 0) {
        if (!input.archiveOnly && draft._count.publications > 0) {
          throw new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message: "Drafts linked to publications cannot be deleted; archive instead",
          });
        }
        await db.$transaction([
          db.postDraft.update({
            where: { id: draft.id },
            data: { status: "ARCHIVED", archivedAt: new Date() },
          }),
          db.publicationApproval.updateMany({
            where: { draftId: draft.id, status: "PENDING" },
            data: { status: "REVOKED", revokedAt: new Date() },
          }),
          db.scheduledPublication.updateMany({
            where: { draftId: draft.id, status: "SCHEDULED" },
            data: { status: "CANCELLED", cancelledAt: new Date() },
          }),
        ]);
        await audit.record({
          userId: input.userId,
          eventType: "DRAFT_ARCHIVED",
          actorType: "USER",
          targetResourceType: "post_draft",
          targetResourceId: draft.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "SUCCESS",
        });
        return { status: "ARCHIVED" };
      }

      await db.postDraft.delete({ where: { id: draft.id } });
      await audit.record({
        userId: input.userId,
        eventType: "DRAFT_DELETED",
        actorType: "USER",
        targetResourceType: "post_draft",
        targetResourceId: draft.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
      });
      return { status: "DELETED" };
    },
  };
}

export type DraftService = ReturnType<typeof createDraftService>;
