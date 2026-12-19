import { z } from "zod";
import { LINKEDIN_MAX_ALT_TEXT_LENGTH, LINKEDIN_MAX_IMAGES_PER_POST } from "../constants/index.js";

export const PostVisibilitySchema = z.enum(["PUBLIC", "CONNECTIONS"]);
export type PostVisibility = z.infer<typeof PostVisibilitySchema>;

export const DraftStatusSchema = z.enum(["ACTIVE", "ARCHIVED"]);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

export const ApprovalStatusSchema = z.enum(["PENDING", "CONSUMED", "REVOKED", "EXPIRED"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const PublicationStatusSchema = z.enum([
  "VALIDATED",
  "AWAITING_APPROVAL",
  "APPROVED",
  "PUBLISHING",
  "PUBLISHED",
  "FAILED",
  "OUTCOME_UNKNOWN",
  "CANCELLED",
]);
export type PublicationStatus = z.infer<typeof PublicationStatusSchema>;

export const AttemptStatusSchema = z.enum(["STARTED", "SUCCEEDED", "FAILED", "OUTCOME_UNKNOWN"]);
export type AttemptStatus = z.infer<typeof AttemptStatusSchema>;

export const FailureCategorySchema = z.enum([
  "VALIDATION_FAILED",
  "APPROVAL_REQUIRED",
  "APPROVAL_EXPIRED",
  "APPROVAL_REVOKED",
  "APPROVAL_ALREADY_USED",
  "APPROVAL_CONTENT_MISMATCH",
  "ACCOUNT_NOT_CONNECTED",
  "ACCOUNT_OWNERSHIP_VIOLATION",
  "PERMISSION_MISSING",
  "TOKEN_EXPIRED",
  "REAUTHORIZATION_REQUIRED",
  "PROVIDER_UNAUTHORIZED",
  "PROVIDER_FORBIDDEN",
  "PROVIDER_RATE_LIMITED",
  "PROVIDER_VALIDATION_FAILED",
  "PROVIDER_UNAVAILABLE",
  "NETWORK_FAILURE",
  "OUTCOME_UNKNOWN",
  "IDEMPOTENCY_CONFLICT",
  "INTERNAL_ERROR",
]);
export type FailureCategory = z.infer<typeof FailureCategorySchema>;

export const MediaTypeSchema = z.enum(["IMAGE", "VIDEO", "DOCUMENT"]);
export type MediaType = z.infer<typeof MediaTypeSchema>;

export const MediaUploadStatusSchema = z.enum(["INITIALIZED", "UPLOADED", "READY", "FAILED"]);
export type MediaUploadStatus = z.infer<typeof MediaUploadStatusSchema>;

export const RegisterMediaRequestSchema = z.object({
  linkedAccountId: z.string().uuid(),
  mediaType: MediaTypeSchema,
  mimeType: z.string().trim().min(3).max(128),
  fileName: z.string().trim().min(1).max(255),
  fileSizeBytes: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
});

export const MediaAssetSummarySchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  mediaType: MediaTypeSchema,
  mimeType: z.string(),
  fileName: z.string(),
  fileSizeBytes: z.number().int().positive(),
  sha256: z.string(),
  providerAssetUrn: z.string().nullable(),
  status: MediaUploadStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type MediaAssetSummaryDto = z.infer<typeof MediaAssetSummarySchema>;

export const DraftMediaAttachmentInputSchema = z.object({
  mediaAssetId: z.string().uuid(),
  altText: z.string().trim().max(LINKEDIN_MAX_ALT_TEXT_LENGTH).nullable().optional(),
});
export type DraftMediaAttachmentInput = z.infer<typeof DraftMediaAttachmentInputSchema>;

export const DraftMediaAttachmentSchema = z.object({
  id: z.string().uuid().optional(),
  mediaAssetId: z.string().uuid(),
  position: z.number().int().nonnegative(),
  altText: z.string().nullable().optional(),
  mediaAsset: MediaAssetSummarySchema.nullable().optional(),
});
export type DraftMediaAttachmentDto = z.infer<typeof DraftMediaAttachmentSchema>;

export const PublicationMediaSnapshotSchema = z.object({
  id: z.string().uuid(),
  mediaAssetId: z.string().uuid().nullable(),
  position: z.number().int().nonnegative(),
  mediaType: MediaTypeSchema,
  mimeType: z.string(),
  fileName: z.string(),
  fileSizeBytes: z.number().int().positive(),
  sha256: z.string(),
  providerAssetUrn: z.string().nullable(),
  altText: z.string().nullable().optional(),
  uploadStatus: MediaUploadStatusSchema,
});
export type PublicationMediaSnapshotDto = z.infer<typeof PublicationMediaSnapshotSchema>;

export const CreateDraftRequestSchema = z.object({
  linkedAccountId: z.string().uuid(),
  text: z.string(),
  visibility: PostVisibilitySchema.default("PUBLIC"),
  mediaAssetId: z.string().uuid().nullable().optional(),
  mediaAssetIds: z.array(z.string().uuid()).max(LINKEDIN_MAX_IMAGES_PER_POST).optional(),
  mediaAttachments: z
    .array(DraftMediaAttachmentInputSchema)
    .max(LINKEDIN_MAX_IMAGES_PER_POST)
    .optional(),
});

export const UpdateDraftRequestSchema = z.object({
  linkedAccountId: z.string().uuid().optional(),
  text: z.string().optional(),
  visibility: PostVisibilitySchema.optional(),
  mediaAssetId: z.string().uuid().nullable().optional(),
  mediaAssetIds: z.array(z.string().uuid()).max(LINKEDIN_MAX_IMAGES_PER_POST).optional(),
  mediaAttachments: z
    .array(DraftMediaAttachmentInputSchema)
    .max(LINKEDIN_MAX_IMAGES_PER_POST)
    .optional(),
  expectedVersionCount: z.number().int().positive(),
});

export const RestoreDraftVersionRequestSchema = z.object({
  versionId: z.string().uuid(),
  expectedVersionCount: z.number().int().positive(),
});

export const DraftVersionSchema = z.object({
  id: z.string().uuid(),
  draftId: z.string().uuid(),
  versionNumber: z.number().int().positive(),
  text: z.string(),
  visibility: PostVisibilitySchema,
  mediaAssetId: z.string().uuid().nullable().optional(),
  mediaAttachments: z.array(DraftMediaAttachmentSchema).optional().default([]),
  contentHash: z.string().length(64),
  createdByUserId: z.string().uuid(),
  createdAt: z.string().datetime(),
});
export type DraftVersionDto = z.infer<typeof DraftVersionSchema>;

export const DraftSummarySchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  currentVersionId: z.string().uuid().nullable(),
  versionCount: z.number().int().positive(),
  status: DraftStatusSchema,
  currentVersion: DraftVersionSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  archivedAt: z.string().datetime().nullable(),
});
export type DraftSummaryDto = z.infer<typeof DraftSummarySchema>;

export const ContentValidationResultSchema = z.object({
  valid: z.boolean(),
  characterCount: z.number().int().nonnegative(),
  maxCharacters: z.number().int().positive(),
  errors: z.array(z.string()),
  warnings: z.array(z.string()),
  accountReady: z.boolean(),
  missingPermissions: z.array(z.string()),
});
export type ContentValidationResult = z.infer<typeof ContentValidationResultSchema>;

export const PreviewResponseSchema = z.object({
  draftId: z.string().uuid(),
  draftVersionId: z.string().uuid(),
  versionNumber: z.number().int().positive(),
  text: z.string(),
  visibility: PostVisibilitySchema,
  characterCount: z.number().int().nonnegative(),
  contentHash: z.string().length(64),
  destinationAccount: z.object({
    id: z.string().uuid(),
    displayName: z.string().nullable(),
    status: z.string(),
    grantedScopes: z.array(z.string()),
  }),
  requiredPermissions: z.array(z.string()),
  mediaAsset: MediaAssetSummarySchema.nullable().optional(),
  mediaAssets: z.array(DraftMediaAttachmentSchema).optional().default([]),
  validation: ContentValidationResultSchema,
  published: z.literal(false),
  createdAt: z.string().datetime(),
});
export type PreviewResponseDto = z.infer<typeof PreviewResponseSchema>;

export const CreateApprovalRequestSchema = z.object({
  draftVersionId: z.string().uuid(),
  confirmExactContent: z.literal(true),
  intendedScheduledForUtc: z.string().datetime().optional(),
  intendedTimezone: z.string().trim().min(1).max(64).optional(),
});

export const ApprovalSummarySchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  draftId: z.string().uuid(),
  draftVersionId: z.string().uuid(),
  approvedContentHash: z.string().length(64),
  approvedOperation: z.string(),
  approvedVisibility: PostVisibilitySchema,
  intendedScheduledForUtc: z.string().datetime().nullable().optional(),
  intendedTimezone: z.string().nullable().optional(),
  status: ApprovalStatusSchema,
  approvedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  consumedAt: z.string().datetime().nullable(),
  revokedAt: z.string().datetime().nullable(),
});
export type ApprovalSummaryDto = z.infer<typeof ApprovalSummarySchema>;

export const PublishRequestSchema = z.object({
  approvalId: z.string().uuid(),
  idempotencyKey: z.string().trim().min(8).max(128),
});

export const PublicationAttemptSchema = z.object({
  id: z.string().uuid(),
  attemptNumber: z.number().int().positive(),
  status: AttemptStatusSchema,
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().nullable(),
  providerStatusCode: z.number().int().nullable(),
  providerRequestId: z.string().nullable(),
  errorCategory: z.string().nullable(),
  safeErrorMessage: z.string().nullable(),
});

export const PublicationSummarySchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  draftId: z.string().uuid(),
  draftVersionId: z.string().uuid(),
  approvalId: z.string().uuid(),
  status: PublicationStatusSchema,
  authorizationMode: z.enum(["REVIEW", "DIRECT", "DRAFT_ONLY"]).default("REVIEW"),
  provider: z.string(),
  providerPostId: z.string().nullable(),
  approvedText: z.string(),
  visibility: PostVisibilitySchema,
  contentHash: z.string().length(64),
  idempotencyKey: z.string(),
  lastErrorCategory: z.string().nullable(),
  safeErrorMessage: z.string().nullable(),
  requestedMediaCount: z.number().int().nonnegative().default(0),
  uploadedMediaCount: z.number().int().nonnegative().default(0),
  submittedMediaCount: z.number().int().nonnegative().default(0),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  publishedAt: z.string().datetime().nullable(),
  attempts: z.array(PublicationAttemptSchema).optional(),
  mediaSnapshots: z.array(PublicationMediaSnapshotSchema).optional().default([]),
});
export type PublicationSummaryDto = z.infer<typeof PublicationSummarySchema>;

export const ApprovalRequestToolOutputSchema = z.object({
  approvalRequired: z.literal(true),
  approvalGranted: z.literal(false),
  draftId: z.string().uuid(),
  draftVersionId: z.string().uuid(),
  versionNumber: z.number().int().positive(),
  visibility: PostVisibilitySchema,
  characterCount: z.number().int().nonnegative(),
  contentHash: z.string().length(64),
  destinationAccount: PreviewResponseSchema.shape.destinationAccount,
  validation: ContentValidationResultSchema,
  humanApprovalUrl: z.string().url(),
  instructions: z.string(),
});
export type ApprovalRequestToolOutput = z.infer<typeof ApprovalRequestToolOutputSchema>;

export const ScheduleStatusSchema = z.enum([
  "SCHEDULED",
  "PROCESSING",
  "COMPLETED",
  "CANCELLED",
  "FAILED",
]);
export type ScheduleStatus = z.infer<typeof ScheduleStatusSchema>;

export const CreateScheduleRequestSchema = z.object({
  approvalId: z.string().uuid(),
  scheduledForUtc: z.string().datetime(),
  timezone: z.string().trim().min(1).max(64),
});

export const RescheduleRequestSchema = z.object({
  approvalId: z.string().uuid(),
  scheduledForUtc: z.string().datetime(),
  timezone: z.string().trim().min(1).max(64),
});

export const ScheduledPublicationSummarySchema = z.object({
  id: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  linkedAccountId: z.string().uuid(),
  draftId: z.string().uuid(),
  draftVersionId: z.string().uuid(),
  approvalId: z.string().uuid(),
  scheduledForUtc: z.string().datetime(),
  timezone: z.string(),
  status: ScheduleStatusSchema,
  publicationId: z.string().uuid().nullable(),
  lastErrorMessage: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  cancelledAt: z.string().datetime().nullable(),
});
export type ScheduledPublicationSummaryDto = z.infer<typeof ScheduledPublicationSummarySchema>;
