import type { ApprovalStatus, ApprovalSummaryDto } from "@linkedin-mcp/shared";
import type { PrismaClient, PublicationApproval } from "@prisma/client";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { AuditService } from "../audit/audit.service.js";
import { buildCanonicalIntent, computeIntentHash } from "../publishing/canonicalIntent.js";
import { validatePostContent } from "../publishing/contentValidator.js";

function effectiveApprovalStatus(a: PublicationApproval): ApprovalStatus {
  if (a.status === "PENDING" && a.expiresAt <= new Date()) {
    return "EXPIRED";
  }
  return a.status;
}

function toApprovalSummary(a: PublicationApproval): ApprovalSummaryDto {
  return {
    id: a.id,
    ownerUserId: a.ownerUserId,
    linkedAccountId: a.linkedAccountId,
    draftId: a.draftId,
    draftVersionId: a.draftVersionId,
    approvedContentHash: a.approvedContentHash,
    approvedOperation: a.approvedOperation,
    approvedVisibility: a.approvedVisibility,
    intendedScheduledForUtc: a.intendedScheduledForUtc?.toISOString() ?? null,
    intendedTimezone: a.intendedTimezone ?? null,
    status: effectiveApprovalStatus(a),
    approvedAt: a.approvedAt.toISOString(),
    expiresAt: a.expiresAt.toISOString(),
    consumedAt: a.consumedAt?.toISOString() ?? null,
    revokedAt: a.revokedAt?.toISOString() ?? null,
  };
}

export function createApprovalService(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  audit: AuditService;
}) {
  const { prisma, config, audit } = deps;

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
    async createApproval(input: {
      userId: string;
      draftId: string;
      draftVersionId: string;
      intendedScheduledForUtc?: string;
      intendedTimezone?: string;
      correlationId?: string;
    }): Promise<ApprovalSummaryDto> {
      const db = requireDb();

      if (
        (input.intendedScheduledForUtc && !input.intendedTimezone) ||
        (!input.intendedScheduledForUtc && input.intendedTimezone)
      ) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "intendedScheduledForUtc and intendedTimezone must both be provided together",
        });
      }

      let scheduledDate: Date | null = null;
      if (input.intendedScheduledForUtc && input.intendedTimezone) {
        try {
          Intl.DateTimeFormat(undefined, { timeZone: input.intendedTimezone });
        } catch {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "Invalid IANA time zone identifier",
          });
        }
        scheduledDate = new Date(input.intendedScheduledForUtc);
        if (Number.isNaN(scheduledDate.getTime()) || scheduledDate.getTime() <= Date.now()) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message: "intendedScheduledForUtc must be a valid future ISO timestamp",
          });
        }
      }

      const draft = await db.postDraft.findFirst({
        where: { id: input.draftId, ownerUserId: input.userId },
        include: {
          linkedAccount: {
            include: { credential: { select: { status: true } } },
          },
          versions: {
            where: { id: input.draftVersionId },
            take: 1,
            include: {
              mediaItems: { orderBy: { position: "asc" } },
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
      if (draft.status !== "ACTIVE") {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "Archived drafts cannot be approved for publication",
        });
      }

      const version = draft.versions[0]!;
      if (draft.currentVersionId !== version.id) {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "Only the latest draft version can be approved",
        });
      }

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

      if (!validation.valid) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: validation.errors.join(" "),
        });
      }
      if (!validation.accountReady) {
        throw new AppError({
          statusCode: 409,
          code: validation.missingPermissions.length > 0 ? "INSUFFICIENT_SCOPE" : "INVALID_STATE",
          message: validation.warnings.join(" ") || "LinkedIn account is not ready for publishing",
        });
      }

      const versionAttachments =
        version.mediaItems && version.mediaItems.length > 0
          ? version.mediaItems.map((m) => ({
              mediaAssetId: m.mediaAssetId,
              altText: m.altText ?? null,
            }))
          : version.mediaAssetId
            ? [{ mediaAssetId: version.mediaAssetId, altText: null }]
            : [];

      const intent = buildCanonicalIntent({
        ownerUserId: input.userId,
        linkedAccountId: account.id,
        providerSubject: account.providerSubject,
        draftId: draft.id,
        draftVersionId: version.id,
        text: version.text,
        visibility: version.visibility,
        mediaAttachments: versionAttachments,
        ...(scheduledDate && input.intendedTimezone
          ? {
              intendedScheduledForUtc: scheduledDate.toISOString(),
              intendedTimezone: input.intendedTimezone,
            }
          : {}),
      });
      const intentHash = computeIntentHash(intent);

      const now = new Date();
      const expiresAt = scheduledDate
        ? new Date(scheduledDate.getTime() + 15 * 60_000)
        : new Date(now.getTime() + config.PUBLICATION_APPROVAL_TTL_SECONDS * 1000);

      const approval = await db.publicationApproval.create({
        data: {
          ownerUserId: input.userId,
          linkedAccountId: account.id,
          draftId: draft.id,
          draftVersionId: version.id,
          approvedContentHash: intentHash,
          approvedOperation: intent.operation,
          approvedVisibility: version.visibility,
          intendedScheduledForUtc: scheduledDate,
          intendedTimezone: input.intendedTimezone ?? null,
          status: "PENDING",
          approvedAt: now,
          expiresAt,
        },
      });

      await audit.record({
        userId: input.userId,
        eventType: "PUBLICATION_APPROVED",
        actorType: "USER",
        targetResourceType: "publication_approval",
        targetResourceId: approval.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: {
          draftId: draft.id,
          draftVersionId: version.id,
          intentHash,
          expiresAt: expiresAt.toISOString(),
        },
      });

      return toApprovalSummary(approval);
    },

    async getApproval(userId: string, approvalId: string): Promise<ApprovalSummaryDto> {
      const db = requireDb();
      const approval = await db.publicationApproval.findFirst({
        where: { id: approvalId, ownerUserId: userId },
      });
      if (!approval) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Publication approval not found",
        });
      }
      return toApprovalSummary(approval);
    },

    async revokeApproval(
      userId: string,
      approvalId: string,
      correlationId?: string,
    ): Promise<ApprovalSummaryDto> {
      const db = requireDb();
      const existing = await db.publicationApproval.findFirst({
        where: { id: approvalId, ownerUserId: userId },
      });
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Publication approval not found",
        });
      }

      const now = new Date();
      const updated = await db.publicationApproval.updateMany({
        where: { id: existing.id, ownerUserId: userId, status: "PENDING" },
        data: { status: "REVOKED", revokedAt: now },
      });

      if (updated.count !== 1) {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "Approval can no longer be revoked",
        });
      }

      await audit.record({
        userId,
        eventType: "PUBLICATION_APPROVAL_REVOKED",
        actorType: "USER",
        targetResourceType: "publication_approval",
        targetResourceId: existing.id,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });

      const refreshed = await db.publicationApproval.findUniqueOrThrow({
        where: { id: existing.id },
      });
      return toApprovalSummary(refreshed);
    },
  };
}

export type ApprovalService = ReturnType<typeof createApprovalService>;
