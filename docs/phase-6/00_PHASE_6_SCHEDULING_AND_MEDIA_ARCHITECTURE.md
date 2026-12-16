# Phase 6 — Advanced Content Management (Scheduling & Media Architecture)

**Verification Date:** December 16, 2026  
**Branch:** `feat/phase-6-advanced-content-management`  
**Execution Guard:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (Mocked execution only; zero real LinkedIn posts scheduled or media uploaded)

---

## 1. Persistent Publication Scheduling Architecture

### 1.1 Data Model & Durable Authorization Binding

- `scheduled_publications` (`ScheduledPublication` in `prisma/schema.prisma`) persists:
  - Tenant ownership (`owner_user_id`), linked account (`linked_account_id`), `draft_id`, `draft_version_id`, and unique `approval_id`.
  - `scheduled_for_utc` (UTC execution timestamp) and `timezone` (validated via `Intl.DateTimeFormat` IANA identifiers).
  - Durable execution lease (`lease_expires_at`) and lifecycle `ScheduleStatus`: `SCHEDULED` → `PROCESSING` → `COMPLETED` | `FAILED` | `CANCELLED`.
- Explicit human approval bound to execution window (`publication_approvals`):
  - `PublicationApproval` supports `intended_scheduled_for_utc` and `intended_timezone` cryptographically included in `approved_content_hash` (`operation: "SCHEDULE_PERSONAL_POST"`), giving durable scheduled approvals an execution window independent of short-lived immediate-publish TTLs.
  - Scheduling rejects unbound immediate approvals (`409 INVALID_STATE`) and timestamp/timezone mismatches (`409 INVALID_STATE`).
  - Rescheduling **requires** a fresh human `approvalId` bound to the new UTC time and timezone, atomically revoking the prior approval.
  - Editing/archiving the draft (`draft.service.ts`) or disconnecting the LinkedIn account (`linkedin.service.ts`) automatically cancels active `SCHEDULED` jobs and revokes their `PENDING` approvals.

### 1.2 Durable Background Worker & Job Queue Evaluation

- **PostgreSQL Library Evaluation (`pg-boss` / Graphile Worker):** Evaluated adding an external queue library versus our native Prisma/PostgreSQL state machine. Retained PostgreSQL compare-and-swap row claiming (`updateMany({ where: { id, status: "SCHEDULED" }, data: { status: "PROCESSING", leaseExpiresAt } })`) + `reconcileStaleSchedules()` startup/lease recovery + `server.ts` background interval (`SCHEDULER_POLL_MS`, disabled in `NODE_ENV=test`) to avoid introducing extra runtime tables, unmanaged schemas, or external dependency attack surface while preserving strict single-execution idempotency.

---

## 2. LinkedIn Media Upload Feasibility & Draft Attachment

| Media Type | Official Endpoint                                                      | Allowed MIME Types                     | Max Size | Provider URN          | Draft/Post Shape                                     |
| ---------- | ---------------------------------------------------------------------- | -------------------------------------- | -------- | --------------------- | ---------------------------------------------------- |
| Image      | `POST https://api.linkedin.com/rest/images?action=initializeUpload`    | `image/jpeg`, `image/png`, `image/gif` | 10 MiB   | `urn:li:image:...`    | `PostDraftVersion.mediaAssetId` + `content.media.id` |
| Video      | `POST https://api.linkedin.com/rest/videos?action=initializeUpload`    | `video/mp4`                            | 200 MiB  | `urn:li:video:...`    | `content.media.{ id, title }`                        |
| Document   | `POST https://api.linkedin.com/rest/documents?action=initializeUpload` | `application/pdf`                      | 100 MiB  | `urn:li:document:...` | `content.media.{ id, title }`                        |

### Media Lifecycle & Safety Controls

- `PostDraftVersion.mediaAssetId` binds uploaded/registered media to immutable draft versions and contributes to `contentHash`.
- `PreviewService` includes attached media metadata and warns if an attached asset is not yet in `READY` state.
- `MediaService.cleanupAbandonedMedia()` prunes stale `INITIALIZED` uploads past the retention window.
- **Safety Gate:** Live HTTP media uploads remain disabled (`403 CAPABILITY_UNAVAILABLE` in `MediaService` when `LINKEDIN_LIVE_PUBLISH_ENABLED=false` or `NODE_ENV=test`, and `501` in `createLiveMediaProvider()`).
