# Phase 4 MCP Tool Suite & Verification

## Registered Tools (`16` Tools + `1` Resource)

| Tool                                                                 | Required Scope        | Annotations       | Security / Approval Invariant                                                                                                                            |
| -------------------------------------------------------------------- | --------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_system_info`                                                    | None (safe metadata)  | `readOnlyHint`    | No secrets or user data                                                                                                                                  |
| `get_service_status`                                                 | None (safe readiness) | `readOnlyHint`    | Honest live DB + flag state                                                                                                                              |
| `get_account_info`                                                   | `account:read`        | `readOnlyHint`    | Owner-scoped, zero tokens                                                                                                                                |
| `check_permissions`                                                  | `account:read`        | `readOnlyHint`    | Owner-scoped capability derivation                                                                                                                       |
| `list_drafts`, `get_draft`, `get_draft_versions`, `preview_post`     | `draft:read`          | `readOnlyHint`    | Strict `ownerUserId` isolation                                                                                                                           |
| `create_draft`, `update_draft`                                       | `draft:write`         | Write             | `update_draft` auto-revokes pending approvals                                                                                                            |
| `delete_draft`                                                       | `draft:write`         | `destructiveHint` | Defaults to `archiveOnly: true`; published drafts cannot be deleted                                                                                      |
| `request_publication_approval`                                       | `publish:request`     | Idempotent        | Generates preview + `humanApprovalUrl`; NEVER creates DB approval                                                                                        |
| `get_approval_status`, `get_publication_status`, `list_publications` | `publish:request`     | `readOnlyHint`    | Owner-scoped; zero secrets                                                                                                                               |
| `publish_post`                                                       | `publish:execute`     | Idempotent        | Strictly requires human-issued `approvalId` + `idempotencyKey`; blocked in `NODE_ENV=test` / `LINKEDIN_LIVE_PUBLISH_ENABLED=false` against live LinkedIn |

## Automated Verification (`76/76` Tests Passing)

- `apps/api/tests/integration/mcp.test.ts` (4 tests): tool & resource discovery (`16` tools, `linkedin://capabilities`), `.strict()` schema rejection, unknown tool error, unauthenticated tool blocking, DNS rebinding / `Host` / `Origin` protection, `MCP_ENABLED=false`.
- `apps/api/tests/integration/mcp.phase4.live.test.ts` (1 end-to-end live-PostgreSQL test): OAuth 2.1 `GET/POST /oauth/authorize`, scope enforcement & `MCP_TOOL_DENIED` audit log, full draft lifecycle, `request_publication_approval` zero-self-approval invariant, prompt-injection `.strict()` rejection, concurrent `Promise.all` `publish_post` single-execution guarantee (`publishSpy` called once), cross-tenant isolation, and archive vs delete guards.
- **Coverage (`npm run test:coverage`):** `96.89%` statements (`>= 90%`), `85.38%` branches (`>= 85%`), `97.98%` functions, `97.60%` lines, `0` `npm audit` vulnerabilities.
