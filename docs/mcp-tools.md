# MCP Tools & REST API Reference

The Streamable HTTP MCP server at `/mcp` exposes **28 authenticated tools** (`apps/api/src/mcp/mcpServer.ts`). Unauthenticated requests to `/mcp` receive an HTTP `401` challenge pointing to `/.well-known/oauth-protected-resource/mcp`.

## MCP Tools (28 Total)

| Domain     | Tool Name                      | Required Scope    | Description                                                                                            |
| ---------- | ------------------------------ | ----------------- | ------------------------------------------------------------------------------------------------------ |
| System     | `get_system_info`              | `account:read`    | Returns service version, phase, and capability flags (no secrets)                                      |
| System     | `get_service_status`           | `account:read`    | Checks live database connectivity and server uptime                                                    |
| Account    | `get_account_info`             | `account:read`    | Lists owned LinkedIn accounts (metadata only; tokens omitted)                                          |
| Account    | `check_permissions`            | `account:read`    | Inspects granted LinkedIn OAuth scopes and token expiration                                            |
| Account    | `get_linkedin_connect_url`     | `account:manage`  | Generates a browser URL to connect a LinkedIn account                                                  |
| Account    | `disconnect_linkedin_account`  | `account:manage`  | Disconnects an owned LinkedIn account and cancels its schedules                                        |
| Policy     | `get_publishing_policy`        | `account:read`    | Inspects the account's `publishingMode` (`REVIEW`, `DIRECT`, `DRAFT_ONLY`)                             |
| Policy     | `disable_direct_publishing`    | `account:manage`  | Reverts an account from `DIRECT` back to `REVIEW` mode                                                 |
| Drafts     | `list_drafts`                  | `draft:read`      | Lists active or archived drafts owned by the user                                                      |
| Drafts     | `get_draft`                    | `draft:read`      | Fetches a single owned draft and its latest version                                                    |
| Drafts     | `get_draft_versions`           | `draft:read`      | Returns immutable version history for an owned draft                                                   |
| Drafts     | `preview_post`                 | `draft:read`      | Renders exact unpublished preview, character count, and media warnings                                 |
| Drafts     | `create_draft`                 | `draft:write`     | Creates an unpublished draft (`v1`) with optional ordered `mediaAssetIds`                              |
| Drafts     | `update_draft`                 | `draft:write`     | Appends a new immutable draft version; auto-revokes pending approvals & schedules                      |
| Drafts     | `delete_draft`                 | `draft:write`     | Archives or deletes an owned unpublished draft                                                         |
| Media      | `list_media_assets`            | `draft:read`      | Lists registered media assets owned by the user                                                        |
| Media      | `ingest_media_from_chat`       | `draft:write`     | Ingests chat files (`_meta["openai/fileParams"]`), HTTPS URLs, or Base64; converts WebP/PDF->PNG       |
| Media      | `attach_media_to_draft`        | `draft:write`     | Attaches or reorders up to 20 media assets on a draft version                                          |
| Approval   | `request_publication_approval` | `publish:request` | Creates a `PENDING` approval intent and human review URL (never self-approves)                         |
| Approval   | `get_approval_status`          | `draft:read`      | Checks approval status (`PENDING`, `CONSUMED`, `REVOKED`, `EXPIRED`)                                   |
| Publishing | `publish_post`                 | `publish:execute` | Executes idempotent LinkedIn publication using an approved intent                                      |
| Publishing | `create_and_publish_post`      | `publish:execute` | End-to-end chat publishing orchestrator (supports `imageFile`/`imageFiles`, `REVIEW` or `DIRECT` mode) |
| History    | `get_publication_status`       | `draft:read`      | Inspects publication status, attempts, submitted caption hash, and post URL                            |
| History    | `list_publications`            | `draft:read`      | Lists the user's owned publications                                                                    |
| Scheduling | `schedule_post`                | `schedule:manage` | Schedules a post with human approval bound to UTC timestamp & timezone                                 |
| Scheduling | `reschedule_post`              | `schedule:manage` | Reschedules with a fresh approval bound to the new UTC window                                          |
| Scheduling | `cancel_scheduled_post`        | `schedule:manage` | Cancels a `SCHEDULED` job and revokes its approval                                                     |
| Scheduling | `get_content_calendar`         | `schedule:manage` | Lists scheduled jobs and publication counts within a UTC date range                                    |

## Core REST Endpoints (`/api/v1/*`)

- **Health & System:** `GET /health/live`, `GET /health/ready`, `GET /api/v1/system/info`, `GET /api/v1/system/integrations`, `GET /api/v1/system/integrations/config`, `GET /api/v1/system/metrics`, `GET /api/v1/openapi.json`
- **Auth:** `/api/v1/auth/{register,login,me,logout,logout-all,verify-email,password/forgot,password/reset,account}` and `/api/v1/auth/google/{start,callback,link}`
- **LinkedIn:** `/api/v1/linkedin/{connect,oauth/callback,accounts,accounts/:accountId,accounts/:accountId/permissions,accounts/:accountId/publishing-policy}`
- **Publishing & Media:** `/api/v1/drafts/*`, `/api/v1/approvals/*`, `/api/v1/publications/*`, `/api/v1/schedules/*`, `/api/v1/media/*`
- **OAuth 2.1:** `/.well-known/*`, `/oauth/{register,authorize,token,revoke}`, `/api/v1/oauth/grants/*`
