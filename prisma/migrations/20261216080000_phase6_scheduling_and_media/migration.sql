-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('SCHEDULED', 'PROCESSING', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT');

-- CreateEnum
CREATE TYPE "MediaUploadStatus" AS ENUM ('INITIALIZED', 'UPLOADED', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "scheduled_publications" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "draft_id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "approval_id" UUID NOT NULL,
    "scheduled_for_utc" TIMESTAMPTZ(6) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL,
    "status" "ScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "publication_id" UUID,
    "last_error_message" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),

    CONSTRAINT "scheduled_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "linked_account_id" UUID NOT NULL,
    "media_type" "MediaType" NOT NULL,
    "mimeType" VARCHAR(128) NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "provider_asset_urn" VARCHAR(128),
    "status" "MediaUploadStatus" NOT NULL DEFAULT 'INITIALIZED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "scheduled_publications_approval_id_key" ON "scheduled_publications"("approval_id");

-- CreateIndex
CREATE INDEX "scheduled_publications_status_scheduled_for_utc_idx" ON "scheduled_publications"("status", "scheduled_for_utc");

-- CreateIndex
CREATE INDEX "scheduled_publications_owner_user_id_scheduled_for_utc_idx" ON "scheduled_publications"("owner_user_id", "scheduled_for_utc");

-- CreateIndex
CREATE INDEX "media_assets_owner_user_id_created_at_idx" ON "media_assets"("owner_user_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "scheduled_publications" ADD CONSTRAINT "scheduled_publications_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_publications" ADD CONSTRAINT "scheduled_publications_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_publications" ADD CONSTRAINT "scheduled_publications_draft_id_fkey" FOREIGN KEY ("draft_id") REFERENCES "post_drafts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_linked_account_id_fkey" FOREIGN KEY ("linked_account_id") REFERENCES "linked_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

