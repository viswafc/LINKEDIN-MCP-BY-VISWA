import { createHash } from "node:crypto";
import type { PublicationStatus, PublicationSummaryDto } from "@linkedin-mcp/shared";
import {
  Prisma,
  type PrismaClient,
  type Publication,
  type PublicationAttempt,
} from "@prisma/client";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { CredentialVault } from "../../security/credentialVault.js";
import type { AuditService } from "../audit/audit.service.js";
import type { LinkedInPublishingProvider } from "../linkedin/linkedinPublishingProvider.js";
import {
  buildCanonicalIntent,
  computeIntentHash,
  deterministicStringify,
} from "./canonicalIntent.js";
import { assertValidPublicationTransition } from "./publicationStateMachine.js";

function toAttemptDto(a: PublicationAttempt) {
  return {
    id: a.id,
    attemptNumber: a.attemptNumber,
    status: a.status,
    startedAt: a.startedAt.toISOString(),
    completedAt: a.completedAt?.toISOString() ?? null,
    providerStatusCode: a.providerStatusCode,
    providerRequestId: a.providerRequestId,
    errorCategory: a.errorCategory,
    safeErrorMessage: a.safeErrorMessage,
  };
}

function toPublicationDto(
  pub: Publication & { attempts?: PublicationAttempt[] },
): PublicationSummaryDto {
  return {
    id: pub.id,
    ownerUserId: pub.ownerUserId,
    linkedAccountId: pub.linkedAccountId,
    draftId: pub.draftId,
    draftVersionId: pub.draftVersionId,
    approvalId: pub.approvalId,
    status: pub.status,
    provider: pub.provider,
    providerPostId: pub.providerPostId,
    approvedText: pub.approvedText,
    visibility: pub.visibility,
    contentHash: pub.contentHash,
    idempotencyKey: pub.idempotencyKey,
    lastErrorCategory: pub.lastErrorCategory,
    safeErrorMessage: pub.safeErrorMessage,
    createdAt: pub.createdAt.toISOString(),
    updatedAt: pub.updatedAt.toISOString(),
    publishedAt: pub.publishedAt?.toISOString() ?? null,
    ...(pub.attempts ? { attempts: pub.attempts.map(toAttemptDto) } : {}),
  };
}

export function createPublishingService(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  vault: CredentialVault;
  publishingProvider: LinkedInPublishingProvider;
  audit: AuditService;
}) {
  const { prisma, config, vault, publishingProvider, audit } = deps;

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
    async publishApprovedDraft(input: {
      userId: string;
      approvalId: string;
      idempotencyKey: string;
      correlationId?: string;
    }): Promise<PublicationSummaryDto> {
      const db = requireDb();

      if (publishingProvider.isLiveHttpProvider && !config.LINKEDIN_LIVE_PUBLISH_ENABLED) {
        throw new AppError({
          statusCode: 403,
          code: "CAPABILITY_UNAVAILABLE",
          message:
            "Live LinkedIn publishing is disabled by configuration (LINKEDIN_LIVE_PUBLISH_ENABLED=false)",
        });
      }

      const requestFingerprint = createHash("sha256")
        .update(deterministicStringify({ approvalId: input.approvalId }))
        .digest("hex");

      // Fast-path idempotency check before attempting atomic reservation.
      const existingIdem = await db.idempotencyRecord.findUnique({
        where: {
          ownerUserId_idempotencyKey: {
            ownerUserId: input.userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existingIdem) {
        if (existingIdem.requestFingerprint !== requestFingerprint) {
          await audit.record({
            userId: input.userId,
            eventType: "DUPLICATE_PUBLICATION_PREVENTED",
            actorType: "USER",
            ...(input.correlationId ? { correlationId: input.correlationId } : {}),
            outcome: "DENIED",
            metadata: { reason: "idempotency_key_conflict" },
          });
          throw new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message: "Idempotency key was already used for a different publication request",
          });
        }
        if (existingIdem.publicationId) {
          const existingPub = await db.publication.findFirst({
            where: { id: existingIdem.publicationId, ownerUserId: input.userId },
            include: { attempts: { orderBy: { attemptNumber: "asc" } } },
          });
          if (existingPub) {
            await audit.record({
              userId: input.userId,
              eventType: "DUPLICATE_PUBLICATION_PREVENTED",
              actorType: "USER",
              targetResourceType: "publication",
              targetResourceId: existingPub.id,
              ...(input.correlationId ? { correlationId: input.correlationId } : {}),
              outcome: "SUCCESS",
              metadata: { reason: "idempotent_replay" },
            });
            return toPublicationDto(existingPub);
          }
        }
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: "Publication request with this idempotency key is already in progress",
        });
      }

      // Atomic reservation + approval consumption inside a short DB transaction.
      const reservation = await db.$transaction(async (tx) => {
        try {
          await tx.idempotencyRecord.create({
            data: {
              ownerUserId: input.userId,
              idempotencyKey: input.idempotencyKey,
              requestFingerprint,
              status: "RESERVED",
            },
          });
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
            throw new AppError({
              statusCode: 409,
              code: "CONFLICT",
              message: "Concurrent duplicate publication request rejected",
            });
          }
          throw err;
        }

        const approval = await tx.publicationApproval.findFirst({
          where: { id: input.approvalId, ownerUserId: input.userId },
          include: {
            draft: true,
            draftVersion: true,
            linkedAccount: { include: { credential: true } },
          },
        });

        if (!approval) {
          throw new AppError({
            statusCode: 404,
            code: "NOT_FOUND",
            message: "Publication approval not found",
          });
        }

        const now = new Date();
        if (approval.status === "REVOKED") {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Publication approval was revoked",
          });
        }
        if (approval.status === "CONSUMED") {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Publication approval was already used",
          });
        }
        if (approval.status === "EXPIRED" || approval.expiresAt <= now) {
          await tx.publicationApproval.updateMany({
            where: { id: approval.id, status: "PENDING" },
            data: { status: "EXPIRED" },
          });
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Publication approval has expired; create a fresh preview and approval",
          });
        }

        if (approval.draft.currentVersionId !== approval.draftVersionId) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Draft was modified after approval; a new approval is required",
          });
        }

        const intent = buildCanonicalIntent({
          ownerUserId: input.userId,
          linkedAccountId: approval.linkedAccountId,
          providerSubject: approval.linkedAccount.providerSubject,
          draftId: approval.draftId,
          draftVersionId: approval.draftVersionId,
          text: approval.draftVersion.text,
          visibility: approval.draftVersion.visibility,
        });
        const intentHash = computeIntentHash(intent);
        if (intentHash !== approval.approvedContentHash) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Publication content hash mismatch",
          });
        }

        const account = approval.linkedAccount;
        if (account.status !== "CONNECTED" || !account.credential) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "LinkedIn account is not connected",
          });
        }
        if (!account.grantedScopes.includes("w_member_social")) {
          throw new AppError({
            statusCode: 403,
            code: "INSUFFICIENT_SCOPE",
            message: "Missing required LinkedIn w_member_social permission",
          });
        }
        if (
          account.credential.status !== "ACTIVE" ||
          (account.tokenExpiresAt !== null && account.tokenExpiresAt <= now)
        ) {
          await tx.linkedAccount.update({
            where: { id: account.id },
            data: { status: "REAUTHORIZATION_REQUIRED" },
          });
          throw new AppError({
            statusCode: 401,
            code: "TOKEN_EXPIRED",
            message: "LinkedIn access token expired; reauthorization is required",
          });
        }

        const consumed = await tx.publicationApproval.updateMany({
          where: { id: approval.id, ownerUserId: input.userId, status: "PENDING" },
          data: { status: "CONSUMED", consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Publication approval could not be consumed",
          });
        }

        const publication = await tx.publication.create({
          data: {
            ownerUserId: input.userId,
            linkedAccountId: account.id,
            draftId: approval.draftId,
            draftVersionId: approval.draftVersionId,
            approvalId: approval.id,
            status: "PUBLISHING",
            provider: "linkedin",
            approvedText: approval.draftVersion.text,
            visibility: approval.draftVersion.visibility,
            contentHash: approval.approvedContentHash,
            idempotencyKey: input.idempotencyKey,
          },
        });

        const attempt = await tx.publicationAttempt.create({
          data: {
            publicationId: publication.id,
            attemptNumber: 1,
            status: "STARTED",
            startedAt: now,
          },
        });

        await tx.idempotencyRecord.update({
          where: {
            ownerUserId_idempotencyKey: {
              ownerUserId: input.userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          data: { publicationId: publication.id, status: "PUBLISHING" },
        });

        return {
          publication,
          attempt,
          intent,
          credential: account.credential,
          accountId: account.id,
        };
      });

      await audit.record({
        userId: input.userId,
        eventType: "PUBLICATION_STARTED",
        actorType: "USER",
        targetResourceType: "publication",
        targetResourceId: reservation.publication.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { approvalId: input.approvalId, intentHash: reservation.publication.contentHash },
      });

      // Decrypt token only inside the trusted provider execution boundary.
      const aad = `${input.userId}:${reservation.accountId}:${reservation.credential.keyVersion}`;
      const accessToken = vault.decrypt(
        {
          ciphertext: Buffer.from(reservation.credential.accessTokenCiphertext),
          iv: Buffer.from(reservation.credential.accessTokenIv),
          tag: Buffer.from(reservation.credential.accessTokenTag),
          keyVersion: reservation.credential.keyVersion,
        },
        aad,
      );

      const outcome = await publishingProvider.publishTextPost(
        {
          accessToken,
          apiVersion: config.LINKEDIN_API_VERSION,
          timeoutMs: config.LINKEDIN_PUBLISH_TIMEOUT_MS,
        },
        reservation.intent,
      );

      const nextStatus: PublicationStatus =
        outcome.kind === "PUBLISHED"
          ? "PUBLISHED"
          : outcome.kind === "OUTCOME_UNKNOWN"
            ? "OUTCOME_UNKNOWN"
            : "FAILED";

      assertValidPublicationTransition("PUBLISHING", nextStatus);

      const completedAt = new Date();
      const updated = await db.$transaction(async (tx) => {
        const pub = await tx.publication.update({
          where: { id: reservation.publication.id },
          data: {
            status: nextStatus,
            ...(outcome.kind === "PUBLISHED"
              ? { providerPostId: outcome.providerPostId, publishedAt: completedAt }
              : {
                  lastErrorCategory: outcome.errorCategory,
                  safeErrorMessage: outcome.safeMessage,
                }),
          },
        });

        const attempt = await tx.publicationAttempt.update({
          where: { id: reservation.attempt.id },
          data: {
            status:
              outcome.kind === "PUBLISHED"
                ? "SUCCEEDED"
                : outcome.kind === "OUTCOME_UNKNOWN"
                  ? "OUTCOME_UNKNOWN"
                  : "FAILED",
            completedAt,
            providerStatusCode: outcome.statusCode,
            providerRequestId: outcome.requestId,
            ...(outcome.kind !== "PUBLISHED"
              ? { errorCategory: outcome.errorCategory, safeErrorMessage: outcome.safeMessage }
              : {}),
          },
        });

        await tx.idempotencyRecord.update({
          where: {
            ownerUserId_idempotencyKey: {
              ownerUserId: input.userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          data: { status: nextStatus },
        });

        return { ...pub, attempts: [attempt] };
      });

      await audit.record({
        userId: input.userId,
        eventType:
          outcome.kind === "PUBLISHED"
            ? "PUBLICATION_SUCCEEDED"
            : outcome.kind === "OUTCOME_UNKNOWN"
              ? "PUBLICATION_OUTCOME_UNKNOWN"
              : "PUBLICATION_FAILED",
        actorType: "USER",
        targetResourceType: "publication",
        targetResourceId: updated.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: outcome.kind === "PUBLISHED" ? "SUCCESS" : "FAILURE",
        ...(outcome.kind !== "PUBLISHED"
          ? { metadata: { errorCategory: outcome.errorCategory } }
          : {}),
      });

      return toPublicationDto(updated);
    },

    async listPublications(
      userId: string,
      options: {
        status?: PublicationStatus;
        linkedAccountId?: string;
        limit?: number;
        offset?: number;
      } = {},
    ): Promise<PublicationSummaryDto[]> {
      const db = requireDb();
      const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
      const offset = Math.max(options.offset ?? 0, 0);

      const pubs = await db.publication.findMany({
        where: {
          ownerUserId: userId,
          ...(options.status ? { status: options.status } : {}),
          ...(options.linkedAccountId ? { linkedAccountId: options.linkedAccountId } : {}),
        },
        include: { attempts: { orderBy: { attemptNumber: "asc" } } },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: limit,
        skip: offset,
      });
      return pubs.map(toPublicationDto);
    },

    async getPublication(userId: string, publicationId: string): Promise<PublicationSummaryDto> {
      const db = requireDb();
      const pub = await db.publication.findFirst({
        where: { id: publicationId, ownerUserId: userId },
        include: { attempts: { orderBy: { attemptNumber: "asc" } } },
      });
      if (!pub) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Publication not found",
        });
      }
      return toPublicationDto(pub);
    },
  };
}

export type PublishingService = ReturnType<typeof createPublishingService>;
