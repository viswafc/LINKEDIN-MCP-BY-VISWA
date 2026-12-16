# MCP Tools & REST API Reference (21 Authenticated Tools)

All MCP tools execute over Streamable HTTP (`/mcp`) protected by host/origin allowlists and OAuth 2.1 Bearer JWTs (`MCP_REQUIRE_AUTH=true`). AI clients **cannot** issue or override human publication approvals.

| Domain     | MCP Tool Name                  | Required Scope    | Behavior & Safeguards                                                                                          |
| ---------- | ------------------------------ | ----------------- | -------------------------------------------------------------------------------------------------------------- |
| System     | `get_system_info`              | `account:read`    | Returns version, phase, and capabilities (no secrets)                                                          |
| System     | `get_service_status`           | `account:read`    | Live database readiness check                                                                                  |
| Account    | `get_account_info`             | `account:read`    | Owned LinkedIn accounts summary (tokens omitted)                                                               |
| Account    | `check_permissions`            | `account:read`    | Inspects granted LinkedIn OAuth scopes & expiration                                                            |
| Drafts     | `list_drafts`                  | `draft:read`      | Lists active/archived drafts owned by authenticated user                                                       |
| Drafts     | `get_draft`                    | `draft:read`      | Fetches single owned draft with latest version                                                                 |
| Drafts     | `get_draft_versions`           | `draft:read`      | Immutable version history for a draft                                                                          |
| Drafts     | `preview_post`                 | `draft:read`      | Exact unpublished preview, validation, and media warnings                                                      |
| Drafts     | `list_media_assets`            | `draft:read`      | Lists registered Image/Video/Document metadata                                                                 |
| Drafts     | `create_draft`                 | `draft:write`     | Creates unpublished draft v1 (optional `mediaAssetId`)                                                         |
| Drafts     | `update_draft`                 | `draft:write`     | Appends immutable draft version; auto-revokes approvals & active schedules                                     |
| Drafts     | `delete_draft`                 | `draft:write`     | Archives or deletes owned unpublished draft                                                                    |
| Approval   | `request_publication_approval` | `publish:request` | Generates review metadata & human approval URL (never approves)                                                |
| Approval   | `get_approval_status`          | `draft:read`      | Checks approval state (`PENDING`, `CONSUMED`, `REVOKED`, `EXPIRED`)                                            |
| Publishing | `publish_approved_post`        | `publish:execute` | Executes idempotent publish ONLY with valid human `approvalId` (`LINKEDIN_LIVE_PUBLISH_ENABLED=false` in test) |
| History    | `get_publication_status`       | `draft:read`      | Inspects durable publication status & attempts                                                                 |
| History    | `list_publications`            | `draft:read`      | Lists user's owned publications                                                                                |
| Scheduling | `schedule_post`                | `schedule:manage` | Schedules post ONLY with human approval bound to exact UTC timestamp & timezone                                |
| Scheduling | `reschedule_post`              | `schedule:manage` | Reschedules ONLY with fresh human `approvalId` for new window; revokes old approval                            |
| Scheduling | `cancel_scheduled_post`        | `schedule:manage` | Cancels `SCHEDULED` job and revokes its `PENDING` approval                                                     |
| Scheduling | `get_content_calendar`         | `schedule:manage` | Lists scheduled jobs + published counts within UTC window                                                      |

## Key REST Endpoints (`/api/v1/*`)

- `/health/live`, `/health/ready`, `/api/v1/system/info`, `/api/v1/system/integrations`, `/api/v1/system/integrations/config`, `/api/v1/system/metrics`, `/api/v1/openapi.json`
- `/api/v1/auth/{register,login,me,logout,logout-all,verify-email,password/forgot,password/reset,account}`
- `/api/v1/linkedin/{connect,oauth/callback,accounts,accounts/:id,accounts/:id/permissions}`
- `/api/v1/drafts/*`, `/api/v1/approvals/*`, `/api/v1/publications/*`, `/api/v1/schedules/*`, `/api/v1/media/*`
- `/oauth/{register,authorize,token}` + `/api/v1/oauth/grants/*` + RFC 9728/8414 `/.well-known/*`
