-- AlterTable
ALTER TABLE "users" ALTER COLUMN "password_hash" DROP NOT NULL;
ALTER TABLE "users" ADD COLUMN "google_subject" VARCHAR(255),
ADD COLUMN "google_email" VARCHAR(320);

-- CreateTable
CREATE TABLE "google_oauth_transactions" (
    "id" UUID NOT NULL,
    "state_hash" CHAR(64) NOT NULL,
    "nonce" VARCHAR(128) NOT NULL,
    "code_verifier" VARCHAR(128) NOT NULL,
    "mode" VARCHAR(16) NOT NULL DEFAULT 'SIGNIN',
    "user_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "google_oauth_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_google_subject_key" ON "users"("google_subject");

-- CreateIndex
CREATE UNIQUE INDEX "google_oauth_transactions_state_hash_key" ON "google_oauth_transactions"("state_hash");

-- CreateIndex
CREATE INDEX "google_oauth_transactions_expires_at_idx" ON "google_oauth_transactions"("expires_at");

-- AddForeignKey
ALTER TABLE "google_oauth_transactions" ADD CONSTRAINT "google_oauth_transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
