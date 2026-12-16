# Phase 4 Summary — Universal MCP Server

**Branch:** `feat/phase-4-universal-mcp-server` (stacked on `feat/phase-3-linkedin-publishing-engine`)  
**Status:** `IMPLEMENTED LOCALLY — STREAMABLE HTTP + MOCKED WORKFLOWS VERIFIED`

## Delivered Capabilities

1. **Universal MCP Server (`apps/api/src/mcp/mcpServer.ts`)**
   - Uses official MCP TypeScript SDK v2 (`@modelcontextprotocol/server@2.5.0`, `@modelcontextprotocol/node@2.1.2`, `@modelcontextprotocol/express@2.0.2`) over Streamable HTTP (`/mcp`).
   - Exposes `16` schema-strict tools across infrastructure, account, draft, preview, approval-request, publication-history, and human-approved publishing domains, plus read-only capability resource `linkedin://capabilities`.
2. **Hardened OAuth 2.1 Resource & Authorization Layer (`oauth21.service.ts`, `oauth21.routes.ts`)**
   - Supports granular scopes: `account:read`, `account:manage`, `draft:read`, `draft:write`, `publish:request`, `publish:execute`.
   - Intersects JWT bearer scopes with persisted PostgreSQL `AuthorizationGrant.scopes`.
   - Adds rate limiting on `/oauth/register` and `/oauth/token`, plus `GET /oauth/authorize` consent preview.
3. **Approval Bypass & Prompt Injection Defense**
   - `.strict()` Zod input schemas reject unknown/injected keys (`confirmExactContent`, `bypassApproval`).
   - `request_publication_approval` never creates a `PublicationApproval` row; only an authenticated human web session (`POST /api/v1/drafts/:id/approvals`) can issue a single-use approval.
   - `publish_post` requires `publish:execute` + valid server-issued human approval + idempotency key (`LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` guard remains active).
