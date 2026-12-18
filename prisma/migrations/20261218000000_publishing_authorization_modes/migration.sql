-- CreateEnum
CREATE TYPE "PublishingAuthorizationMode" AS ENUM ('REVIEW', 'DIRECT', 'DRAFT_ONLY');

-- AlterTable
ALTER TABLE "linked_accounts"
ADD COLUMN "publishing_mode" "PublishingAuthorizationMode" NOT NULL DEFAULT 'REVIEW',
ADD COLUMN "direct_publish_enabled_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "publications"
ADD COLUMN "authorization_mode" "PublishingAuthorizationMode" NOT NULL DEFAULT 'REVIEW';
