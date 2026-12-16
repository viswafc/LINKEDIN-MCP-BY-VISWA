# Phase 6 — Advanced Content Management (Scheduling & Media Architecture)

**Verification Date:** December 16, 2026  
**Branch:** `feat/phase-6-advanced-content-management`  
**Execution Guard:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (Mocked execution only; zero real LinkedIn posts scheduled or media uploaded)

---

## 1. Persistent Publication Scheduling Architecture

### 1.1 Data Model & Invariants

- Table `scheduled_publications` (`ScheduledPublication` in `prisma/schema.prisma`) persists:
  - Tenant ownership (`owner_user_id`), linked account (`linked_account_id`), `draft_id`, `draft_version_id`, and `approval_id`.
  - `scheduled_for_utc` (UTC execution timestamp) and `timezone` (validated against `Intl.DateTimeFormat` IANA identifiers).
  - Durable lifecycle state `ScheduleStatus`: `SCHEDULED` → `PROCESSING` → `COMPLETED` | `FAILED` | `CANCELLED`.
- Explicit human approval prerequisite:
  - Scheduling requires an existing, unexpired `PENDING` human `PublicationApproval` created for the current `draftVersionId`.
  - Editing or archiving the draft automatically transitions any `SCHEDULED` rows for that draft to `CANCELLED` (`apps/api/src/modules/drafts/draft.service.ts`), preventing silent publication of altered text.
  - Explicit cancellation (`POST /api/v1/schedules/:scheduleId/cancel` or `cancel_scheduled_post`) atomically marks the schedule `CANCELLED` and revokes its `PENDING` `PublicationApproval`.

### 1.2 Durable Background Processing & Concurrency Safety

- `SchedulingService.processDueSchedules(asOf)` scans `status = SCHEDULED AND scheduledForUtc <= asOf`.
- Each due row is claimed atomically using `prisma.scheduledPublication.updateMany({ where: { id, status: "SCHEDULED" }, data: { status: "PROCESSING" } })`.
- Only the winning worker proceeds and invokes `publishingService.publishApprovedDraft` with deterministic idempotency key `sched-${job.id}`.
- Concurrent worker ticks cannot double-publish the same schedule.

---

## 2. LinkedIn Media Upload Feasibility Research

| Media Type | Official Endpoint                                                      | Allowed MIME Types (Validated Baseline) | Max Size Baseline | Provider Asset URN Prefix | `POST /rest/posts` Attachment Shape |
| ---------- | ---------------------------------------------------------------------- | --------------------------------------- | ----------------- | ------------------------- | ----------------------------------- |
| Image      | `POST https://api.linkedin.com/rest/images?action=initializeUpload`    | `image/jpeg`, `image/png`, `image/gif`  | 10 MiB            | `urn:li:image:...`        | `content: { media: { id } }`        |
| Video      | `POST https://api.linkedin.com/rest/videos?action=initializeUpload`    | `video/mp4`                             | 200 MiB           | `urn:li:video:...`        | `content: { media: { id, title } }` |
| Document   | `POST https://api.linkedin.com/rest/documents?action=initializeUpload` | `application/pdf`                       | 100 MiB           | `urn:li:document:...`     | `content: { media: { id, title } }` |

### Official Evidence & Limitations

- LinkedIn REST Media APIs require the same OAuth 2.0 Bearer token (`w_member_social`), `LinkedIn-Version: 202611` (`YYYYMM`), and `X-Restli-Protocol-Version: 2.0.0` headers.
- Media upload is a two-step upload-then-reference flow (`initializeUpload` → HTTP `PUT` binary upload to LinkedIn upload URL → attach asset URN in `POST /rest/posts`).
- **Safety Gate:** `createLiveMediaProvider()` refuses live external uploads (`403 CAPABILITY_UNAVAILABLE` in `MediaService` when `LINKEDIN_LIVE_PUBLISH_ENABLED=false` or `NODE_ENV=test`, and `501` default stub). Only mocked upload registration/completion flows run in automated verification until separate live verification is approved.

---

## 3. REST & MCP Interfaces

### REST Endpoints (`/api/v1/schedules`, `/api/v1/media`)

- `POST /api/v1/schedules` (session + CSRF)
- `GET /api/v1/schedules/calendar?from=...&to=...` (session)
- `PATCH /api/v1/schedules/:scheduleId` (session + CSRF)
- `POST /api/v1/schedules/:scheduleId/cancel` (session + CSRF)
- `POST /api/v1/media/initialize` (session + CSRF)
- `POST /api/v1/media/:mediaId/complete` (session + CSRF)
- `GET /api/v1/media` (session)

### MCP Tools (`apps/api/src/mcp/mcpServer.ts`)

- `schedule_post` (`schedule:manage`)
- `reschedule_post` (`schedule:manage`)
- `cancel_scheduled_post` (`schedule:manage`)
- `get_content_calendar` (`schedule:manage`)
- `list_media_assets` (`draft:read`)
