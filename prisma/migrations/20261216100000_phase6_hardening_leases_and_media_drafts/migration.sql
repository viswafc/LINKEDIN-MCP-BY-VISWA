-- AlterTable
ALTER TABLE "post_draft_versions" ADD COLUMN     "media_asset_id" UUID;

-- AlterTable
ALTER TABLE "publication_approvals" ADD COLUMN     "intended_scheduled_for_utc" TIMESTAMPTZ(6),
ADD COLUMN     "intended_timezone" VARCHAR(64);

-- AlterTable
ALTER TABLE "scheduled_publications" ADD COLUMN     "lease_expires_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "media_assets_status_created_at_idx" ON "media_assets"("status", "created_at");

-- CreateIndex
CREATE INDEX "scheduled_publications_status_lease_expires_at_idx" ON "scheduled_publications"("status", "lease_expires_at");

-- AddForeignKey
ALTER TABLE "post_draft_versions" ADD CONSTRAINT "post_draft_versions_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

