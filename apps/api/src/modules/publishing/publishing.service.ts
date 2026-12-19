import { createHash, randomUUID } from "node:crypto";
import {
  LINKEDIN_MAX_IMAGES_PER_POST,
  type PublicationStatus,
  type PublicationSummaryDto,
} from "@linkedin-mcp/shared";
import {
  Prisma,
  type PrismaClient,
  type Publication,
  type PublicationAttempt,
  type PublicationMediaSnapshot,
} from "@prisma/client";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { CredentialVault } from "../../security/credentialVault.js";
import type { AuditService } from "../audit/audit.service.js";
import type {
  LinkedInPostMediaAttachment,
  LinkedInPublishingProvider,
} from "../linkedin/linkedinPublishingProvider.js";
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
  pub: Publication & {
    attempts?: PublicationAttempt[];
    mediaSnapshots?: PublicationMediaSnapshot[];
  },
): PublicationSummaryDto {
  return {
    id: pub.id,
    ownerUserId: pub.ownerUserId,
    linkedAccountId: pub.linkedAccountId,
    draftId: pub.draftId,
    draftVersionId: pub.draftVersionId,
    approvalId: pub.approvalId,
    status: pub.status,
    authorizationMode: pub.authorizationMode,
    provider: pub.provider,
    providerPostId: pub.providerPostId,
    approvedText: pub.approvedText,
    visibility: pub.visibility,
    contentHash: pub.contentHash,
    idempotencyKey: pub.idempotencyKey,
    lastErrorCategory: pub.lastErrorCategory,
    safeErrorMessage: pub.safeErrorMessage,
    requestedMediaCount: pub.requestedMediaCount,
    uploadedMediaCount: pub.uploadedMediaCount,
    submittedMediaCount: pub.submittedMediaCount,
    createdAt: pub.createdAt.toISOString(),
    updatedAt: pub.updatedAt.toISOString(),
    publishedAt: pub.publishedAt?.toISOString() ?? null,
    ...(pub.attempts ? { attempts: pub.attempts.map(toAttemptDto) } : {}),
    mediaSnapshots: (pub.mediaSnapshots ?? []).map((s) => ({
      id: s.id,
      mediaAssetId: s.mediaAssetId,
      position: s.position,
      mediaType: s.mediaType,
      mimeType: s.mimeType,
      fileName: s.fileName,
      fileSizeBytes: s.fileSizeBytes,
      sha256: s.sha256,
      providerAssetUrn: s.providerAssetUrn,
      altText: s.altText,
      uploadStatus: s.uploadStatus,
    })),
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
      authorizationMode?: "REVIEW" | "DIRECT";
      correlationId?: string;
    }): Promise<PublicationSummaryDto> {
      const db = requireDb();

      if (
        publishingProvider.isLiveHttpProvider &&
        (!config.LINKEDIN_LIVE_PUBLISH_ENABLED || config.NODE_ENV === "test")
      ) {
        throw new AppError({
          statusCode: 403,
          code: "CAPABILITY_UNAVAILABLE",
          message:
            "Live LinkedIn publishing is disabled by configuration (LINKEDIN_LIVE_PUBLISH_ENABLED=false)",
        });
      }

      const staleCutoff = new Date(Date.now() - config.LINKEDIN_PUBLISH_TIMEOUT_MS - 5_000);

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
            if (existingPub.status === "PUBLISHING" && existingPub.createdAt <= staleCutoff) {
              await this.reconcileStalePublishing(staleCutoff, existingPub.id);
              const refreshed = await db.publication.findFirst({
                where: { id: existingPub.id, ownerUserId: input.userId },
                include: { attempts: { orderBy: { attemptNumber: "asc" } } },
              });
              if (refreshed) {
                return toPublicationDto(refreshed);
              }
            }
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

      let expiredAccountId: string | null = null;
      // Atomic reservation + approval consumption inside a short DB transaction.
      const reservation = await db
        .$transaction(async (tx) => {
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
              draftVersion: {
                include: {
                  mediaAsset: true,
                  mediaItems: {
                    orderBy: { position: "asc" },
                    include: { mediaAsset: true },
                  },
                },
              },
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

          const rawMediaEntries =
            approval.draftVersion.mediaItems && approval.draftVersion.mediaItems.length > 0
              ? approval.draftVersion.mediaItems.map((m) => ({
                  mediaAssetId: m.mediaAssetId,
                  position: m.position,
                  altText: m.altText ?? null,
                  mediaAsset: m.mediaAsset,
                }))
              : approval.draftVersion.mediaAssetId
                ? [
                    {
                      mediaAssetId: approval.draftVersion.mediaAssetId,
                      position: 0,
                      altText: null,
                      mediaAsset: approval.draftVersion.mediaAsset,
                    },
                  ]
                : [];

          if (rawMediaEntries.length > LINKEDIN_MAX_IMAGES_PER_POST) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message: `Post exceeds maximum supported LinkedIn image count (${LINKEDIN_MAX_IMAGES_PER_POST}).`,
            });
          }

          const mediaAttachments: LinkedInPostMediaAttachment[] = [];
          for (const entry of rawMediaEntries) {
            const asset = entry.mediaAsset;
            if (
              !asset ||
              asset.ownerUserId !== input.userId ||
              asset.status !== "READY" ||
              !asset.providerAssetUrn
            ) {
              throw new AppError({
                statusCode: 409,
                code: "INVALID_STATE",
                message: `Attached media asset at position ${entry.position + 1} is not READY for publication`,
              });
            }
            if (rawMediaEntries.length >= 2 && asset.mediaType !== "IMAGE") {
              throw new AppError({
                statusCode: 400,
                code: "VALIDATION_ERROR",
                message: "Multi-image LinkedIn posts only support IMAGE attachments.",
              });
            }
            mediaAttachments.push({
              providerAssetUrn: asset.providerAssetUrn,
              mediaType: asset.mediaType,
              title: asset.fileName,
              ...(entry.altText ? { altText: entry.altText } : {}),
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
            mediaAttachments: rawMediaEntries.map((e) => ({
              mediaAssetId: e.mediaAssetId,
              altText: e.altText,
            })),
            ...(approval.intendedScheduledForUtc
              ? { intendedScheduledForUtc: approval.intendedScheduledForUtc.toISOString() }
              : {}),
            ...(approval.intendedTimezone ? { intendedTimezone: approval.intendedTimezone } : {}),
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
            expiredAccountId = account.id;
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
              authorizationMode: input.authorizationMode ?? "REVIEW",
              provider: "linkedin",
              approvedText: approval.draftVersion.text,
              visibility: approval.draftVersion.visibility,
              contentHash: approval.approvedContentHash,
              idempotencyKey: input.idempotencyKey,
              requestedMediaCount: rawMediaEntries.length,
              uploadedMediaCount: mediaAttachments.length,
              submittedMediaCount: 0,
              ...(rawMediaEntries.length > 0
                ? {
                    mediaSnapshots: {
                      create: rawMediaEntries.map((entry, idx) => ({
                        id: randomUUID(),
                        mediaAssetId: entry.mediaAssetId,
                        position: idx,
                        mediaType: entry.mediaAsset!.mediaType,
                        mimeType: entry.mediaAsset!.mimeType,
                        fileName: entry.mediaAsset!.fileName,
                        fileSizeBytes: entry.mediaAsset!.fileSizeBytes,
                        sha256: entry.mediaAsset!.sha256,
                        providerAssetUrn: entry.mediaAsset!.providerAssetUrn,
                        altText: entry.altText,
                        uploadStatus: entry.mediaAsset!.status,
                      })),
                    },
                  }
                : {}),
            },
            include: { mediaSnapshots: { orderBy: { position: "asc" } } },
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
            media:
              mediaAttachments.length === 1
                ? mediaAttachments[0]
                : mediaAttachments.length >= 2
                  ? mediaAttachments
                  : undefined,
            mediaCount: mediaAttachments.length,
            credential: account.credential,
            accountId: account.id,
          };
        })
        .catch(async (err) => {
          if (expiredAccountId) {
            // Persist status change outside the rolled-back reservation transaction.
            await db.linkedAccount.updateMany({
              where: { id: expiredAccountId, userId: input.userId },
              data: { status: "REAUTHORIZATION_REQUIRED" },
            });
          }
          throw err;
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
      let accessToken: string;
      try {
        const aad = `${input.userId}:${reservation.accountId}:${reservation.credential.keyVersion}`;
        accessToken = vault.decrypt(
          {
            ciphertext: Buffer.from(reservation.credential.accessTokenCiphertext),
            iv: Buffer.from(reservation.credential.accessTokenIv),
            tag: Buffer.from(reservation.credential.accessTokenTag),
            keyVersion: reservation.credential.keyVersion,
          },
          aad,
        );
      } catch {
        const failedAt = new Date();
        await db.$transaction([
          db.publication.update({
            where: { id: reservation.publication.id },
            data: {
              status: "FAILED",
              lastErrorCategory: "INTERNAL_ERROR",
              safeErrorMessage: "Unable to decrypt LinkedIn credential",
            },
          }),
          db.publicationAttempt.update({
            where: { id: reservation.attempt.id },
            data: {
              status: "FAILED",
              completedAt: failedAt,
              errorCategory: "INTERNAL_ERROR",
              safeErrorMessage: "Unable to decrypt LinkedIn credential",
            },
          }),
          db.idempotencyRecord.update({
            where: {
              ownerUserId_idempotencyKey: {
                ownerUserId: input.userId,
                idempotencyKey: input.idempotencyKey,
              },
            },
            data: { status: "FAILED" },
          }),
        ]);
        await audit.record({
          userId: input.userId,
          eventType: "PUBLICATION_FAILED",
          actorType: "USER",
          targetResourceType: "publication",
          targetResourceId: reservation.publication.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "FAILURE",
          metadata: { errorCategory: "INTERNAL_ERROR" },
        });
        throw new AppError({
          statusCode: 500,
          code: "INTERNAL_ERROR",
          message: "Unable to decrypt LinkedIn credential",
        });
      }

      let outcome;
      try {
        outcome = await publishingProvider.publishTextPost(
          {
            accessToken,
            apiVersion: config.LINKEDIN_API_VERSION,
            timeoutMs: config.LINKEDIN_PUBLISH_TIMEOUT_MS,
          },
          reservation.intent,
          reservation.media,
        );
      } catch {
        outcome = {
          kind: "OUTCOME_UNKNOWN" as const,
          errorCategory: "OUTCOME_UNKNOWN" as const,
          statusCode: null,
          requestId: null,
          safeMessage:
            "Unexpected error during provider transmission; verify on LinkedIn before retrying.",
        };
      }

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
              ? {
                  providerPostId: outcome.providerPostId,
                  publishedAt: completedAt,
                  submittedMediaCount: reservation.mediaCount,
                }
              : {
                  lastErrorCategory: outcome.errorCategory,
                  safeErrorMessage: outcome.safeMessage,
                }),
          },
          include: { mediaSnapshots: { orderBy: { position: "asc" } } },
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

    async publishDirectDraft(input: {
      userId: string;
      draftId: string;
      idempotencyKey: string;
      correlationId?: string;
    }): Promise<PublicationSummaryDto> {
      const db = requireDb();

      // Replay check before creating any server-issued direct-mode approval record.
      const existingIdem = await db.idempotencyRecord.findUnique({
        where: {
          ownerUserId_idempotencyKey: {
            ownerUserId: input.userId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existingIdem?.publicationId) {
        const existingPub = await db.publication.findFirst({
          where: { id: existingIdem.publicationId, ownerUserId: input.userId },
          include: { attempts: { orderBy: { attemptNumber: "asc" } } },
        });
        if (existingPub) {
          if (existingPub.draftId !== input.draftId) {
            throw new AppError({
              statusCode: 409,
              code: "CONFLICT",
              message: "Idempotency key was already used for a different draft",
            });
          }
          return toPublicationDto(existingPub);
        }
      }

      const draft = await db.postDraft.findFirst({
        where: { id: input.draftId, ownerUserId: input.userId },
        include: {
          linkedAccount: true,
          versions: {
            orderBy: { versionNumber: "desc" },
            take: 1,
            include: { mediaItems: { orderBy: { position: "asc" } } },
          },
        },
      });
      const currentVersion = draft?.versions[0];
      if (!draft || !currentVersion) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Draft not found",
        });
      }

      if (draft.linkedAccount.publishingMode === "DRAFT_ONLY") {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message:
            "This LinkedIn account is in Draft-Only mode. Publishing is disabled in Account settings.",
        });
      }
      if (draft.linkedAccount.publishingMode !== "DIRECT") {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message:
            "This LinkedIn account is in Review mode. Request and confirm human approval before publishing, or enable Direct Publishing Mode in Account settings.",
        });
      }

      const versionAttachments =
        currentVersion.mediaItems && currentVersion.mediaItems.length > 0
          ? currentVersion.mediaItems.map((m) => ({
              mediaAssetId: m.mediaAssetId,
              altText: m.altText ?? null,
            }))
          : currentVersion.mediaAssetId
            ? [{ mediaAssetId: currentVersion.mediaAssetId, altText: null }]
            : [];

      const intent = buildCanonicalIntent({
        ownerUserId: input.userId,
        linkedAccountId: draft.linkedAccountId,
        providerSubject: draft.linkedAccount.providerSubject,
        draftId: draft.id,
        draftVersionId: currentVersion.id,
        text: currentVersion.text,
        visibility: currentVersion.visibility,
        mediaAttachments: versionAttachments,
      });
      const contentHash = computeIntentHash(intent);
      const now = new Date();

      const approval = await db.publicationApproval.create({
        data: {
          ownerUserId: input.userId,
          linkedAccountId: draft.linkedAccountId,
          draftId: draft.id,
          draftVersionId: currentVersion.id,
          approvedOperation: "PUBLISH_NOW",
          approvedContentHash: contentHash,
          approvedVisibility: currentVersion.visibility,
          status: "PENDING",
          approvedAt: now,
          expiresAt: new Date(now.getTime() + 60_000),
        },
      });

      await audit.record({
        userId: input.userId,
        eventType: "DIRECT_PUBLISH_AUTHORIZED",
        actorType: "MCP_CLIENT",
        targetResourceType: "draft",
        targetResourceId: draft.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: {
          authorizationMode: "DIRECT",
          draftVersionId: currentVersion.id,
          contentHash,
        },
      });

      return this.publishApprovedDraft({
        userId: input.userId,
        approvalId: approval.id,
        idempotencyKey: input.idempotencyKey,
        authorizationMode: "DIRECT",
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
      });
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
        include: {
          attempts: { orderBy: { attemptNumber: "asc" } },
          mediaSnapshots: { orderBy: { position: "asc" } },
        },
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
        include: {
          attempts: { orderBy: { attemptNumber: "asc" } },
          mediaSnapshots: { orderBy: { position: "asc" } },
        },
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

    /** Transitions crashed/stale PUBLISHING records to OUTCOME_UNKNOWN without auto-retrying. */
    async reconcileStalePublishing(
      staleBefore?: Date,
      onlyPublicationId?: string,
    ): Promise<number> {
      if (!prisma) return 0;
      const cutoff =
        staleBefore ?? new Date(Date.now() - config.LINKEDIN_PUBLISH_TIMEOUT_MS - 5_000);
      const stalePubs = await prisma.publication.findMany({
        where: {
          status: "PUBLISHING",
          createdAt: { lte: cutoff },
          ...(onlyPublicationId ? { id: onlyPublicationId } : {}),
        },
        select: { id: true, ownerUserId: true, idempotencyKey: true },
      });

      let count = 0;
      const now = new Date();
      const safeMsg =
        "Publication interrupted before confirmation (crash recovery); verify on LinkedIn before retrying.";

      for (const pub of stalePubs) {
        assertValidPublicationTransition("PUBLISHING", "OUTCOME_UNKNOWN");
        const updatedCount = await prisma.$transaction(async (tx) => {
          const res = await tx.publication.updateMany({
            where: { id: pub.id, status: "PUBLISHING" },
            data: {
              status: "OUTCOME_UNKNOWN",
              lastErrorCategory: "OUTCOME_UNKNOWN",
              safeErrorMessage: safeMsg,
            },
          });
          if (res.count !== 1) return 0;

          await tx.publicationAttempt.updateMany({
            where: { publicationId: pub.id, status: "STARTED" },
            data: {
              status: "OUTCOME_UNKNOWN",
              completedAt: now,
              errorCategory: "OUTCOME_UNKNOWN",
              safeErrorMessage: safeMsg,
            },
          });
          await tx.idempotencyRecord.updateMany({
            where: {
              ownerUserId: pub.ownerUserId,
              idempotencyKey: pub.idempotencyKey,
              status: "PUBLISHING",
            },
            data: { status: "OUTCOME_UNKNOWN" },
          });
          return 1;
        });

        if (updatedCount === 1) {
          count += 1;
          await audit.record({
            userId: pub.ownerUserId,
            eventType: "PUBLICATION_OUTCOME_UNKNOWN",
            actorType: "SYSTEM",
            targetResourceType: "publication",
            targetResourceId: pub.id,
            outcome: "FAILURE",
            metadata: { reason: "crash_recovery_reconciled" },
          });
        }
      }
      return count;
    },
  };
}

export type PublishingService = ReturnType<typeof createPublishingService>;
