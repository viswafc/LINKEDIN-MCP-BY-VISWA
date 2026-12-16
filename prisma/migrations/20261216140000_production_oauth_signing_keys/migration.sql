-- CreateEnum
CREATE TYPE "OAuthSigningKeyStatus" AS ENUM ('ACTIVE', 'VERIFY_ONLY', 'RETIRED');

-- CreateTable
CREATE TABLE "oauth_signing_keys" (
    "id" UUID NOT NULL,
    "kid" VARCHAR(128) NOT NULL,
    "algorithm" VARCHAR(16) NOT NULL,
    "public_jwk" JSONB NOT NULL,
    "encrypted_private_key" TEXT NOT NULL,
    "key_version" INTEGER NOT NULL DEFAULT 1,
    "status" "OAuthSigningKeyStatus" NOT NULL DEFAULT 'ACTIVE',
    "activated_at" TIMESTAMPTZ(6),
    "rotated_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_signing_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "oauth_signing_keys_kid_key" ON "oauth_signing_keys"("kid");

-- CreateIndex
CREATE INDEX "oauth_signing_keys_status_created_at_idx" ON "oauth_signing_keys"("status", "created_at");
