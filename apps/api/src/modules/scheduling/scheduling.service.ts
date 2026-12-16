import type { ScheduledPublicationSummaryDto } from "@linkedin-mcp/shared";
import type { PrismaClient, ScheduledPublication } from "@prisma/client";
import { AppError } from "../../core/errors.js";
import type { AuditService } from "../audit/audit.service.js";
import type { PublishingService } from "../publishing/publishing.service.js";

export function isValidIanaTimeZone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

function toScheduleDto(s: ScheduledPublication): ScheduledPublicationSummaryDto {
  return {
    id: s.id,
    ownerUserId: s.ownerUserId,
    linkedAccountId: s.linkedAccountId,
    draftId: s.draftId,
    draftVersionId: s.draftVersionId,
    approvalId: s.approvalId,
    scheduledForUtc: s.scheduledForUtc.toISOString(),
    timezone: s.timezone,
    status: s.status,
    publicationId: s.publicationId,
    lastErrorMessage: s.lastErrorMessage,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
    cancelledAt: s.cancelledAt?.toISOString() ?? null,
  };
}

export function createSchedulingService(deps: {
  prisma: PrismaClient | null;
  publishingService: PublishingService;
  audit: AuditService;
}) {
  const { prisma, publishingService, audit } = deps;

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
    async schedulePost(input: {
      userId: string;
      approvalId: string;
      scheduledForUtc: string;
      timezone: string;
      correlationId?: string;
    }): Promise<ScheduledPublicationSummaryDto> {
      const db = requireDb();
      if (!isValidIanaTimeZone(input.timezone)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Invalid IANA time zone identifier",
        });
      }

      const scheduledAt = new Date(input.scheduledForUtc);
      if (Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "scheduledForUtc must be a valid future ISO timestamp",
        });
      }

      const created = await db.$transaction(async (tx) => {
        const approval = await tx.publicationApproval.findFirst({
          where: { id: input.approvalId, ownerUserId: input.userId },
          include: { draft: true },
        });
        if (!approval) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Publication approval not found",
          });
        }
        if (approval.status !== "PENDING" || approval.expiresAt <= new Date()) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Only active PENDING human approvals can be scheduled",
          });
        }
        if (approval.draft.currentVersionId !== approval.draftVersionId) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Draft changed after approval; a fresh human approval is required",
          });
        }
        if (!approval.intendedScheduledForUtc || !approval.intendedTimezone) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message:
              "Immediate publication approval cannot be used for scheduling; create a scheduling approval bound to target UTC time and timezone",
          });
        }
        if (
          approval.intendedScheduledForUtc.getTime() !== scheduledAt.getTime() ||
          approval.intendedTimezone !== input.timezone
        ) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message:
              "Scheduled time or timezone does not match the human-approved execution window",
          });
        }

        // Align approval expiration to cover the approved scheduled execution window.
        await tx.publicationApproval.update({
          where: { id: approval.id },
          data: {
            expiresAt: new Date(
              Math.max(approval.expiresAt.getTime(), scheduledAt.getTime() + 15 * 60_000),
            ),
          },
        });

        return tx.scheduledPublication.create({
          data: {
            ownerUserId: input.userId,
            linkedAccountId: approval.linkedAccountId,
            draftId: approval.draftId,
            draftVersionId: approval.draftVersionId,
            approvalId: approval.id,
            scheduledForUtc: scheduledAt,
            timezone: input.timezone,
            status: "SCHEDULED",
          },
        });
      });

      await audit.record({
        userId: input.userId,
        eventType: "SCHEDULE_CREATED",
        actorType: "USER",
        targetResourceType: "scheduled_publication",
        targetResourceId: created.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: {
          scheduledForUtc: created.scheduledForUtc.toISOString(),
          timezone: created.timezone,
        },
      });

      return toScheduleDto(created);
    },

    async reschedulePost(input: {
      userId: string;
      scheduleId: string;
      approvalId: string;
      scheduledForUtc: string;
      timezone: string;
      correlationId?: string;
    }): Promise<ScheduledPublicationSummaryDto> {
      const db = requireDb();
      if (!isValidIanaTimeZone(input.timezone)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Invalid IANA time zone identifier",
        });
      }
      const nextTime = new Date(input.scheduledForUtc);
      if (Number.isNaN(nextTime.getTime()) || nextTime.getTime() <= Date.now()) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "scheduledForUtc must be in the future",
        });
      }

      const now = new Date();
      const updated = await db.$transaction(async (tx) => {
        const existing = await tx.scheduledPublication.findFirst({
          where: { id: input.scheduleId, ownerUserId: input.userId },
        });
        if (!existing) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Scheduled publication not found",
          });
        }
        if (existing.status !== "SCHEDULED") {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Only SCHEDULED entries can be rescheduled",
          });
        }
        if (input.approvalId === existing.approvalId) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message:
              "Changing scheduled execution time invalidates prior approval; a fresh approval is required",
          });
        }

        const freshApproval = await tx.publicationApproval.findFirst({
          where: { id: input.approvalId, ownerUserId: input.userId },
          include: { draft: true },
        });
        if (!freshApproval) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "New scheduling approval not found",
          });
        }
        if (
          freshApproval.status !== "PENDING" ||
          freshApproval.expiresAt <= now ||
          freshApproval.draftId !== existing.draftId ||
          freshApproval.draft.currentVersionId !== freshApproval.draftVersionId
        ) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Fresh PENDING scheduling approval for this draft is required",
          });
        }
        if (
          !freshApproval.intendedScheduledForUtc ||
          freshApproval.intendedScheduledForUtc.getTime() !== nextTime.getTime() ||
          freshApproval.intendedTimezone !== input.timezone
        ) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message:
              "Rescheduled time and timezone must match the new human-approved execution window",
          });
        }

        // Invalidate the previous approval before committing the new schedule window.
        await tx.publicationApproval.updateMany({
          where: { id: existing.approvalId, status: "PENDING" },
          data: { status: "REVOKED", revokedAt: now },
        });

        const lock = await tx.scheduledPublication.updateMany({
          where: { id: existing.id, ownerUserId: input.userId, status: "SCHEDULED" },
          data: {
            approvalId: freshApproval.id,
            draftVersionId: freshApproval.draftVersionId,
            scheduledForUtc: nextTime,
            timezone: input.timezone,
          },
        });
        if (lock.count !== 1) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Only SCHEDULED entries can be rescheduled",
          });
        }
        return tx.scheduledPublication.findUniqueOrThrow({ where: { id: existing.id } });
      });

      await audit.record({
        userId: input.userId,
        eventType: "SCHEDULE_RESCHEDULED",
        actorType: "USER",
        targetResourceType: "scheduled_publication",
        targetResourceId: updated.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
      });

      return toScheduleDto(updated);
    },

    async cancelSchedule(input: {
      userId: string;
      scheduleId: string;
      correlationId?: string;
    }): Promise<ScheduledPublicationSummaryDto> {
      const db = requireDb();
      const now = new Date();

      const cancelled = await db.$transaction(async (tx) => {
        const existing = await tx.scheduledPublication.findFirst({
          where: { id: input.scheduleId, ownerUserId: input.userId },
        });
        if (!existing) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Scheduled publication not found",
          });
        }
        const lock = await tx.scheduledPublication.updateMany({
          where: { id: existing.id, ownerUserId: input.userId, status: "SCHEDULED" },
          data: { status: "CANCELLED", cancelledAt: now },
        });
        if (lock.count !== 1) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Only SCHEDULED entries can be cancelled",
          });
        }
        await tx.publicationApproval.updateMany({
          where: { id: existing.approvalId, status: "PENDING" },
          data: { status: "REVOKED", revokedAt: now },
        });
        return tx.scheduledPublication.findUniqueOrThrow({ where: { id: existing.id } });
      });

      await audit.record({
        userId: input.userId,
        eventType: "SCHEDULE_CANCELLED",
        actorType: "USER",
        targetResourceType: "scheduled_publication",
        targetResourceId: cancelled.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
      });

      return toScheduleDto(cancelled);
    },

    async getCalendar(
      userId: string,
      options: { from?: string; to?: string } = {},
    ): Promise<{ schedules: ScheduledPublicationSummaryDto[]; publishedCount: number }> {
      const db = requireDb();
      const fromDate = options.from ? new Date(options.from) : undefined;
      const toDate = options.to ? new Date(options.to) : undefined;

      const schedules = await db.scheduledPublication.findMany({
        where: {
          ownerUserId: userId,
          ...(fromDate || toDate
            ? {
                scheduledForUtc: {
                  ...(fromDate ? { gte: fromDate } : {}),
                  ...(toDate ? { lte: toDate } : {}),
                },
              }
            : {}),
        },
        orderBy: [{ scheduledForUtc: "asc" }, { id: "asc" }],
        take: 100,
      });

      const publishedCount = await db.publication.count({
        where: { ownerUserId: userId, status: "PUBLISHED" },
      });

      return { schedules: schedules.map(toScheduleDto), publishedCount };
    },

    /** Durable PostgreSQL worker tick with lease expiration & crash recovery. */
    async processDueSchedules(asOf: Date = new Date(), leaseMs = 120_000): Promise<number> {
      if (!prisma) return 0;
      const due = await prisma.scheduledPublication.findMany({
        where: { status: "SCHEDULED", scheduledForUtc: { lte: asOf } },
        orderBy: { scheduledForUtc: "asc" },
        take: 20,
      });

      let processed = 0;
      for (const job of due) {
        const leaseUntil = new Date(asOf.getTime() + leaseMs);
        const claim = await prisma.scheduledPublication.updateMany({
          where: { id: job.id, status: "SCHEDULED" },
          data: { status: "PROCESSING", leaseExpiresAt: leaseUntil },
        });
        if (claim.count !== 1) continue;

        try {
          const pub = await publishingService.publishApprovedDraft({
            userId: job.ownerUserId,
            approvalId: job.approvalId,
            idempotencyKey: `sched-${job.id}`,
          });
          await prisma.scheduledPublication.update({
            where: { id: job.id },
            data: {
              status: pub.status === "PUBLISHED" ? "COMPLETED" : "FAILED",
              publicationId: pub.id,
              leaseExpiresAt: null,
              lastErrorMessage: pub.safeErrorMessage,
            },
          });
          await audit.record({
            userId: job.ownerUserId,
            eventType: "SCHEDULE_EXECUTED",
            actorType: "SYSTEM",
            targetResourceType: "scheduled_publication",
            targetResourceId: job.id,
            outcome: pub.status === "PUBLISHED" ? "SUCCESS" : "FAILURE",
            metadata: { publicationId: pub.id, status: pub.status },
          });
          processed += 1;
        } catch (err) {
          const msg = err instanceof Error ? err.message.slice(0, 450) : "Execution error";
          await prisma.scheduledPublication.update({
            where: { id: job.id },
            data: { status: "FAILED", leaseExpiresAt: null, lastErrorMessage: msg },
          });
          await audit.record({
            userId: job.ownerUserId,
            eventType: "SCHEDULE_EXECUTED",
            actorType: "SYSTEM",
            targetResourceType: "scheduled_publication",
            targetResourceId: job.id,
            outcome: "FAILURE",
            metadata: { reason: msg },
          });
          processed += 1;
        }
      }
      return processed;
    },

    /** Recovers crashed worker jobs whose execution lease expired while in PROCESSING state. */
    async reconcileStaleSchedules(asOf: Date = new Date()): Promise<number> {
      if (!prisma) return 0;
      const stale = await prisma.scheduledPublication.findMany({
        where: { status: "PROCESSING", leaseExpiresAt: { lte: asOf } },
        take: 50,
      });

      let recovered = 0;
      for (const job of stale) {
        const res = await prisma.scheduledPublication.updateMany({
          where: { id: job.id, status: "PROCESSING" },
          data: {
            status: "FAILED",
            leaseExpiresAt: null,
            lastErrorMessage:
              "Worker execution lease expired; verify LinkedIn publication state before rescheduling.",
          },
        });
        if (res.count === 1) {
          await audit.record({
            userId: job.ownerUserId,
            eventType: "SCHEDULE_EXECUTED",
            actorType: "SYSTEM",
            targetResourceType: "scheduled_publication",
            targetResourceId: job.id,
            outcome: "FAILURE",
            metadata: { reason: "worker_lease_expired" },
          });
          recovered += 1;
        }
      }
      return recovered;
    },
  };
}

export type SchedulingService = ReturnType<typeof createSchedulingService>;
