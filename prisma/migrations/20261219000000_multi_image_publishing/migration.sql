-- AlterTable
ALTER TABLE "publications" ADD COLUMN     "requested_media_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "submitted_media_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "uploaded_media_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "post_draft_version_media" (
    "id" UUID NOT NULL,
    "draft_version_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "alt_text" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_draft_version_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_media_snapshots" (
    "id" UUID NOT NULL,
    "publication_id" UUID NOT NULL,
    "media_asset_id" UUID,
    "position" INTEGER NOT NULL,
    "media_type" "MediaType" NOT NULL,
    "mime_type" VARCHAR(128) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "provider_asset_urn" VARCHAR(128),
    "alt_text" VARCHAR(1000),
    "upload_status" "MediaUploadStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publication_media_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "post_draft_version_media_draft_version_id_position_idx" ON "post_draft_version_media"("draft_version_id", "position");

-- CreateIndex
CREATE INDEX "post_draft_version_media_media_asset_id_idx" ON "post_draft_version_media"("media_asset_id");

-- CreateIndex
CREATE UNIQUE INDEX "post_draft_version_media_draft_version_id_position_key" ON "post_draft_version_media"("draft_version_id", "position");

-- CreateIndex
CREATE INDEX "publication_media_snapshots_publication_id_position_idx" ON "publication_media_snapshots"("publication_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "publication_media_snapshots_publication_id_position_key" ON "publication_media_snapshots"("publication_id", "position");

-- AddForeignKey
ALTER TABLE "post_draft_version_media" ADD CONSTRAINT "post_draft_version_media_draft_version_id_fkey" FOREIGN KEY ("draft_version_id") REFERENCES "post_draft_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "post_draft_version_media" ADD CONSTRAINT "post_draft_version_media_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_media_snapshots" ADD CONSTRAINT "publication_media_snapshots_publication_id_fkey" FOREIGN KEY ("publication_id") REFERENCES "publications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_media_snapshots" ADD CONSTRAINT "publication_media_snapshots_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

