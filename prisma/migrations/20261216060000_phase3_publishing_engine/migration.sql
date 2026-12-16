-- CreateEnum
CREATE TYPE "DraftStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PostVisibility" AS ENUM ('PUBLIC', 'CONNECTIONS');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'CONSUMED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('VALIDATED', 'AWAITING_APPROVAL', 'APPROVED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'OUTCOME_UNKNOWN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('STARTED', 'SUCCEEDED', 'FAILED', 'OUTCOME_UNKNOWN');

-- CreateTable
CREATE TABLE "post_drafts" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "current_version_id" UUID,
    "version_count" INTEGER NOT NULL DEFAULT 1,
    "status" "DraftStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "archived_at" TIMESTAMPTZ(6),

    CONSTRAINT "post_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "post_draft_versions" (
    "id" UUID NOT NULL,
    "draft_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "visibility" "PostVisibility" NOT NULL DEFAULT 'PUBLIC',
    "content_hash" CHAR(64) NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_draft_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_approvals" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "draft_id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "approved_content_hash" CHAR(64) NOT NULL,
    "approved_operation" VARCHAR(64) NOT NULL,
    "approved_visibility" "PostVisibility" NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approved_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publication_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publications" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "draft_id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "approval_id" UUID NOT NULL,
    "status" "PublicationStatus" NOT NULL,
    "provider" VARCHAR(32) NOT NULL DEFAULT 'linkedin',
    "provider_post_id" VARCHAR(255),
    "approved_text" TEXT NOT NULL,
    "visibility" "PostVisibility" NOT NULL,
    "content_hash" CHAR(64) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "last_error_category" VARCHAR(64),
    "safe_error_message" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "published_at" TIMESTAMPTZ(6),

    CONSTRAINT "publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_attempts" (
    "id" UUID NOT NULL,
    "publication_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "provider_status_code" INTEGER,
    "provider_request_id" VARCHAR(128),
    "error_category" VARCHAR(64),
    "safe_error_message" VARCHAR(500),

    CONSTRAINT "publication_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_fingerprint" CHAR(64) NOT NULL,
    "publication_id" UUID,
    "status" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "post_drafts_owner_user_id_status_updated_at_idx" ON "post_drafts"("owner_user_id", "status", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "post_drafts_linked_account_id_idx" ON "post_drafts"("linked_account_id");

-- CreateIndex
CREATE INDEX "post_draft_versions_draft_id_created_at_idx" ON "post_draft_versions"("draft_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "post_draft_versions_draft_id_version_number_key" ON "post_draft_versions"("draft_id", "version_number");

-- CreateIndex
CREATE INDEX "publication_approvals_owner_user_id_draft_id_status_idx" ON "publication_approvals"("owner_user_id", "draft_id", "status");

-- CreateIndex
CREATE INDEX "publication_approvals_expires_at_idx" ON "publication_approvals"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "publications_approval_id_key" ON "publications"("approval_id");

-- CreateIndex
CREATE INDEX "publications_owner_user_id_status_created_at_idx" ON "publications"("owner_user_id", "status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "publications_linked_account_id_created_at_idx" ON "publications"("linked_account_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "publications_owner_user_id_idempotency_key_key" ON "publications"("owner_user_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "publication_attempts_publication_id_attempt_number_key" ON "publication_attempts"("publication_id", "attempt_number");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_owner_user_id_idempotency_key_key" ON "idempotency_records"("owner_user_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "post_drafts" ADD CONSTRAINT "post_drafts_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_drafts" ADD CONSTRAINT "post_drafts_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_draft_versions" ADD CONSTRAINT "post_draft_versions_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "post_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_draft_versions" ADD CONSTRAINT "post_draft_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approvals" ADD CONSTRAINT "publication_approvals_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approvals" ADD CONSTRAINT "publication_approvals_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approvals" ADD CONSTRAINT "publication_approvals_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "post_drafts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approvals" ADD CONSTRAINT "publication_approvals_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "post_draft_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "post_drafts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "post_draft_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publications" ADD CONSTRAINT "publications_approval_id_fkey" FOREIGN KEY ("approval_id") REFERENCES "publication_approvals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_attempts" ADD CONSTRAINT "publication_attempts_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "publications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

