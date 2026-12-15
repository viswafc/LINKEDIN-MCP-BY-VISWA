# 09 — MCP Tool Contracts

**Verification Date:** 2026-12-15  
**Principle:** Tools return both human-readable `content` and schema-validated `structuredContent`. Every tool requires an authenticated MCP OAuth 2.1 Bearer token. Unsupported LinkedIn capabilities (analytics, reading member feed without `r_member_social`) are gated by **Capability Discovery** and return `CAPABILITY_UNAVAILABLE` rather than faking results.

---

## 1. Capability Discovery

`check_permissions` (and `get_account_info`) inspects the connected account's `granted_scopes` and token expiration:

- `w_member_social` present & token valid -> `canPublishPersonal: true`, `canDeletePersonalPost: true`.
- `w_organization_social` absent -> `canPublishOrganization: false` (reason: `REQUIRES_COMMUNITY_MANAGEMENT_API`).
- `r_member_social` absent -> `canReadAnalytics: false` (reason: `REQUIRES_APPROVED_READ_SCOPE`).

---

## 2. Tool Contract Summary (All 21 Tools)

| Tool                           | Category   | ReadOnly | Destructive         | Approval Req               | Idempotent      | Scope / Prereq                              | Phase   |
| ------------------------------ | ---------- | -------- | ------------------- | -------------------------- | --------------- | ------------------------------------------- | ------- |
| `connect_linkedin`             | Account    | No       | No                  | OAuth Consent              | Yes             | MCP Auth                                    | **MVP** |
| `get_account_info`             | Account    | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | **MVP** |
| `check_permissions`            | Account    | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | **MVP** |
| `disconnect_linkedin`          | Account    | No       | **Yes**             | Confirmation               | Yes             | MCP Auth                                    | **MVP** |
| `create_draft`                 | Drafts     | No       | No                  | No                         | No              | MCP Auth                                    | **MVP** |
| `update_draft`                 | Drafts     | No       | No                  | No (invalidates approval)  | Yes             | MCP Auth                                    | **MVP** |
| `list_drafts`                  | Drafts     | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | **MVP** |
| `preview_post`                 | Drafts     | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | **MVP** |
| `delete_draft`                 | Drafts     | No       | **Yes**             | Client Hint                | Yes             | MCP Auth                                    | **MVP** |
| `request_publication_approval` | Publishing | No       | No                  | Generates URL              | Yes             | `w_member_social`                           | **MVP** |
| `publish_post`                 | Publishing | No       | No (external write) | **Strict Server Approval** | **Yes** (keyed) | `w_member_social` + valid `approval_id`     | **MVP** |
| `get_publishing_history`       | Management | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | **MVP** |
| `upload_media`                 | Publishing | No       | No                  | No                         | No              | `w_member_social`                           | Phase 6 |
| `delete_post`                  | Publishing | No       | **Yes**             | **Strict Server Approval** | Yes             | `w_member_social`                           | Phase 6 |
| `schedule_post`                | Scheduling | No       | No                  | **Strict Server Approval** | Yes             | `w_member_social` + valid `approval_id`     | Phase 6 |
| `reschedule_post`              | Scheduling | No       | No                  | **Re-approval Req**        | Yes             | `w_member_social`                           | Phase 6 |
| `cancel_scheduled_post`        | Scheduling | No       | **Yes**             | Client Hint                | Yes             | MCP Auth                                    | Phase 6 |
| `get_content_calendar`         | Scheduling | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | Phase 6 |
| `manage_preferences`           | Management | No       | No                  | No                         | Yes             | MCP Auth                                    | Phase 6 |
| `get_activity_logs`            | Management | **Yes**  | No                  | No                         | Yes             | MCP Auth                                    | Phase 6 |
| `get_post_analytics`           | Management | **Yes**  | No                  | No                         | Yes             | `r_member_social` / `r_organization_social` | Gated   |

---

## 3. Core MVP Tool Schemas (Representative Contracts)

### `connect_linkedin`

- **Input:** `{}`
- **Output:** `{ status: "CONNECTED" | "PENDING_OAUTH", authorizeUrl?: string, expiresAt?: string }`
- **Behavior:** Never returns tokens. If not connected or expired, returns a single-use state-bound URL to the web OAuth flow.

### `create_draft`

- **Input:** `{ bodyText: string (1..3000), linkUrl?: string (url), linkedAccountId?: string (uuid) }`
- **Output:** `{ draftId: string, versionId: string, versionNumber: number, contentHash: string, status: "DRAFT" }`
- **Errors:** `VALIDATION_ERROR`, `ACCOUNT_NOT_FOUND`.

### `preview_post`

- **Input:** `{ draftId: string (uuid) }`
- **Output:** `{ draftId: string, versionNumber: number, characterCount: number, exceedsFold: boolean, bodyText: string, linkUrl?: string, targetAccountName: string, approvalStatus: string }`

### `request_publication_approval`

- **Input:** `{ draftId: string (uuid), operationType: "PUBLISH_NOW" | "SCHEDULE", scheduledAtIso?: string }`
- **Output:** `{ approvalId: string, approvalUrl: string, expiresAt: string, draftVersionId: string, status: "AWAITING_APPROVAL" }`
- **Behavior:** Returns a secure web URL where the human reviews the exact draft version and clicks Approve.

### `publish_post`

- **Input:** `{ draftId: string (uuid), approvalId: string (uuid), idempotencyKey: string (uuid) }`
- **Output:** `{ status: "PUBLISHED" | "OUTCOME_UNKNOWN" | "REAUTHORIZATION_REQUIRED", linkedinPostUrn?: string, postUrl?: string, publishedAt?: string }`
- **Errors:** `APPROVAL_REQUIRED`, `APPROVAL_INVALIDATED` (draft edited after approval), `APPROVAL_EXPIRED`, `TOKEN_EXPIRED`, `RATE_LIMITED` (HTTP 429), `PROVIDER_ERROR`.
- **Example Prompt:** _"Publish my approved announcement draft now."_ -> Server checks `approvalId` in DB, posts to `https://api.linkedin.com/rest/posts`, returns verified `urn:li:share:...`.

### `get_publishing_history`

- **Input:** `{ limit?: number (1..50), cursor?: string }`
- **Output:** `{ items: Array<{ draftId, linkedinPostUrn, status, publishedAt }>, nextCursor?: string }`

### `get_post_analytics` (Gated / Disabled in MVP)

- **Behavior:** Checks `granted_scopes` for `r_member_social` / `r_organization_social`. Returns structured error `CAPABILITY_UNAVAILABLE` with explanation that Community Management API approval is required.
