# 08 — Conceptual Database Design

**Verification Date:** 2026-12-15  
**Target Engine:** PostgreSQL 16+ (with `pg-boss` schema for Phase 6+ scheduling)  
**Note:** Conceptual schema only — no migrations created in Phase 0.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ linked_accounts : owns
    users ||--o{ authorization_grants : grants
    users ||--o{ drafts : authors
    users ||--o{ media_assets : uploads
    users ||--o{ user_preferences : configures
    users ||--o{ audit_logs : generates

    linked_accounts ||--|| encrypted_credentials : secures
    linked_accounts ||--o{ drafts : targets
    linked_accounts ||--o{ scheduled_posts : publishes_to
    linked_accounts ||--o{ published_posts : owns

    drafts ||--o{ draft_versions : has
    drafts ||--o{ approvals : requires
    draft_versions ||--o{ approvals : binds_to

    approvals ||--o{ scheduled_posts : authorizes
    approvals ||--o{ publishing_attempts : authorizes

    scheduled_posts ||--o{ publishing_attempts : triggers
    publishing_attempts ||--o| published_posts : produces
```

---

## 2. Data Dictionary

| Table                   | Primary Key        | Key Columns & Constraints                                                                                                                                                                                                                                                                              | Isolation / Security / Retention                                              |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `users`                 | `id` (UUID)        | `email` (UNIQUE), `password_hash`, `display_name`, `created_at`, `deleted_at`                                                                                                                                                                                                                          | Soft-delete + 24h hard purge on deletion request.                             |
| `linked_accounts`       | `id` (UUID)        | `user_id` (FK -> `users`), `provider` (`'linkedin'`), `provider_account_id` (`urn:li:person:...`), `display_name`, `granted_scopes` (`text[]`), `status` (`CONNECTED`, `EXPIRED`, `DISCONNECTED`), UNIQUE(`user_id`, `provider`, `provider_account_id`)                                                | Always filtered by `user_id`.                                                 |
| `encrypted_credentials` | `id` (UUID)        | `linked_account_id` (UNIQUE FK -> `linked_accounts`), `ciphertext` (`bytea`), `iv` (`bytea`), `auth_tag` (`bytea`), `key_version` (`int`), `expires_at` (`timestamptz`)                                                                                                                                | AES-256-GCM; immediately deleted on disconnect.                               |
| `authorization_grants`  | `id` (UUID)        | `user_id` (FK), `client_id`, `client_name`, `scopes` (`text[]`), `token_jti_hash`, `expires_at`, `revoked_at`                                                                                                                                                                                          | Tracks MCP OAuth 2.1 client grants per user.                                  |
| `drafts`                | `id` (UUID)        | `user_id` (FK), `linked_account_id` (FK, nullable), `current_version_id` (FK), `status` (`DRAFT`, `AWAITING_APPROVAL`, `APPROVED`, `SCHEDULED`, `PUBLISHED`, `ARCHIVED`), `created_at`, `updated_at`                                                                                                   | Indexed on `(user_id, status, updated_at DESC)`.                              |
| `draft_versions`        | `id` (UUID)        | `draft_id` (FK), `version_number` (`int`), `body_text` (`text`), `link_url` (`text`), `media_asset_ids` (`uuid[]`), `content_hash` (`char(64)` SHA-256), `created_at`                                                                                                                                  | Immutable once created; UNIQUE(`draft_id`, `version_number`).                 |
| `media_assets`          | `id` (UUID)        | `user_id` (FK), `storage_key`, `mime_type`, `byte_size`, `sha256`, `linkedin_asset_urn`, `status` (`PENDING_UPLOAD`, `READY`, `REGISTERED`, `EXPIRED`), `expires_at`                                                                                                                                   | Temporary staging purged after publish or TTL (7 days).                       |
| `approvals`             | `id` (UUID)        | `user_id` (FK), `linked_account_id` (FK), `draft_id` (FK), `draft_version_id` (FK), `content_hash`, `operation_type` (`PUBLISH_NOW`, `SCHEDULE`), `scheduled_at` (`timestamptz`), `status` (`PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`, `INVALIDATED`, `CONSUMED`), `expires_at`, `approved_at`      | Single-use (`CONSUMED` on publish); invalidated if `draft_versions` advances. |
| `scheduled_posts`       | `id` (UUID)        | `user_id` (FK), `linked_account_id` (FK), `draft_id` (FK), `draft_version_id` (FK), `approval_id` (FK), `pg_boss_job_id`, `scheduled_at_utc` (`timestamptz`), `user_timezone`, `status` (`SCHEDULED`, `PROCESSING`, `PUBLISHED`, `FAILED`, `OUTCOME_UNKNOWN`, `CANCELLED`, `REAUTHORIZATION_REQUIRED`) | Indexed on `(status, scheduled_at_utc)`.                                      |
| `publishing_attempts`   | `id` (UUID)        | `user_id` (FK), `linked_account_id` (FK), `draft_version_id` (FK), `approval_id` (FK), `idempotency_key` (UNIQUE UUID), `http_status`, `error_code`, `status` (`IN_FLIGHT`, `SUCCEEDED`, `FAILED`, `OUTCOME_UNKNOWN`), `attempted_at`                                                                  | Prevents duplicate publishing via unique `idempotency_key`.                   |
| `published_posts`       | `id` (UUID)        | `user_id` (FK), `linked_account_id` (FK), `publishing_attempt_id` (UNIQUE FK), `linkedin_post_urn` (`text`), `post_url`, `published_at`                                                                                                                                                                | Stores only verified provider URNs; purged on account deletion.               |
| `user_preferences`      | `user_id` (PK, FK) | `default_timezone`, `default_tone`, `default_hashtags` (`text[]`), `updated_at`                                                                                                                                                                                                                        | One row per user.                                                             |
| `audit_logs`            | `id` (UUID)        | `user_id` (FK, nullable), `actor_type` (`USER`, `MCP_CLIENT`, `WORKER`, `SYSTEM`), `action`, `resource_type`, `resource_id`, `correlation_id`, `metadata_redacted` (`jsonb`), `created_at`                                                                                                             | Append-only; 90-day retention; zero tokens/PII secrets.                       |

---

## 3. Transaction & Isolation Rules

- **Tenant Isolation:** Every service method accepts `authenticatedUserId` from the verified OAuth/session context (never from tool arguments) and includes `WHERE user_id = $authenticatedUserId`.
- **Approval Consumption Transaction:** `publish_post` opens a serializable/row-locked transaction (`SELECT ... FOR UPDATE` on `approvals`), verifies `status = 'APPROVED'`, `expires_at > now()`, and `draft.current_version_id = approval.draft_version_id`, inserts `publishing_attempts(status='IN_FLIGHT')`, and marks approval `CONSUMED` before calling LinkedIn.
