# 02 — Product Requirements

**Verification Date:** 2026-12-15

Requirements are split into **MVP (Phase 1–5)** and **Future / Post-MVP (Phase 6–8)** with unique traceable IDs (`FR-*` for Functional, `NFR-*` for Non-Functional).

---

## 1. Functional Requirements (FR)

### 1.1 Identity, Onboarding & Accounts

| ID         | Requirement                                      | Scope  | Acceptance Criteria                                                                                                                                                                                                             |
| ---------- | ------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **FR-001** | User registration & authentication               | MVP    | Users can register/sign in to the web control plane via secure email/password or OIDC; passwords hashed with Argon2id; sessions stored securely with `HttpOnly`, `Secure`, `SameSite=Lax` cookies.                              |
| **FR-002** | LinkedIn account OAuth connection                | MVP    | Users can initiate 3-legged LinkedIn OAuth 2.0/OIDC (`openid`, `profile`, `email`, `w_member_social`) with `state` and `nonce` validation; encrypted tokens and member URN (`urn:li:person:...`) are stored on success.         |
| **FR-003** | AI client OAuth 2.1 authorization                | MVP    | MCP clients authenticate via OAuth 2.1 + PKCE (`S256`) using `/.well-known/oauth-protected-resource` (`RFC 9728`) and `/.well-known/oauth-authorization-server` (`RFC 8414`); LinkedIn tokens are never returned to AI clients. |
| **FR-004** | Account connection status & permission discovery | MVP    | `get_account_info` and `check_permissions` return connected member name, token expiration timestamp, and exact granted LinkedIn scopes/capabilities.                                                                            |
| **FR-005** | Multiple LinkedIn account support                | Future | A single user can connect multiple LinkedIn accounts (e.g., personal + approved org pages) and select a target destination per draft.                                                                                           |
| **FR-006** | Account disconnection & data deletion            | MVP    | Users can disconnect LinkedIn via web UI or `disconnect_linkedin`; encrypted tokens are immediately purged/revoked locally, pending scheduled jobs are cancelled, and user data export/deletion is supported.                   |

### 1.2 Drafts, Previews & Approvals

| ID         | Requirement                                 | Scope | Acceptance Criteria                                                                                                                                                                                                                                                |
| ---------- | ------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **FR-007** | Draft creation, editing, listing & deletion | MVP   | `create_draft`, `update_draft`, `list_drafts`, and `delete_draft` persist versioned drafts scoped to the authenticated user.                                                                                                                                       |
| **FR-008** | Post preview                                | MVP   | `preview_post` returns formatted character count, truncation warning (LinkedIn "see more" fold), link metadata, media references, and target account details.                                                                                                      |
| **FR-009** | Explicit human publication approval         | MVP   | Publishing requires an explicit approval record bound to `user_id`, `linked_account_id`, `draft_id`, `draft_version_id`, content hash, and operation type. Editing a draft invalidates prior approvals. AI clients cannot pass `approved=true` to bypass approval. |

### 1.3 Publishing, Media & Scheduling

| ID         | Requirement                                            | Scope                             | Acceptance Criteria                                                                                                                                                                              |
| ---------- | ------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **FR-010** | Verified personal-profile text publishing              | MVP                               | `publish_post` submits `POST https://api.linkedin.com/rest/posts` with idempotency protection and returns the verified LinkedIn post URN (`x-restli-id`) on HTTP 201.                            |
| **FR-011** | Supported media publishing (images, videos, documents) | Future (Phase 6)                  | Users upload media via secure signed URLs or supported MCP flows; server registers and uploads via LinkedIn Images/Videos/Documents APIs before publishing.                                      |
| **FR-012** | Persistent scheduling, rescheduling & cancellation     | Future (Phase 6)                  | `schedule_post`, `reschedule_post`, and `cancel_scheduled_post` store UTC-normalized jobs in `pg-boss` using user timezone preferences; workers execute only previously approved draft versions. |
| **FR-013** | Content calendar & publishing history                  | MVP (History) / Future (Calendar) | `get_publishing_history` lists application-recorded attempts and published post URNs (MVP); `get_content_calendar` merges upcoming scheduled jobs and history (Phase 6).                         |
| **FR-014** | Supported post management (delete/comments/reactions)  | Future                            | Permitted operations (e.g., `delete_post` for app-created posts) execute only if the required scope is active; unsupported operations return structured `CAPABILITY_UNAVAILABLE` errors.         |
| **FR-015** | Authorized analytics                                   | Future (Approved Apps Only)       | `get_post_analytics` is disabled unless the connected app/account holds `r_member_social` or `r_organization_social`.                                                                            |
| **FR-016** | User preferences & activity logs                       | Future (Phase 6)                  | `manage_preferences` stores tone, default hashtags, and timezone; `get_activity_logs` exposes redacted audit events.                                                                             |

---

## 2. Non-Functional Requirements (NFR)

| ID          | Category                  | Requirement & Measurable Target                                                                                                                            |
| ----------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **NFR-001** | Security                  | AES-256-GCM encryption at rest for all OAuth tokens; zero secrets in logs, errors, or MCP responses; OAuth 2.1 + PKCE (`S256`) for all remote MCP clients. |
| **NFR-002** | Multi-Tenant Isolation    | Every database query and MCP tool handler enforces `user_id` ownership; cross-tenant access returns `403`/`404` in 100% of automated isolation tests.      |
| **NFR-003** | Reliability & Idempotency | Zero duplicate posts on network retries or worker restarts; ambiguous provider timeouts transition to `OUTCOME_UNKNOWN` rather than blind retry.           |
| **NFR-004** | Privacy & Compliance      | Enforce LinkedIn data minimization and retention limits; full account/data deletion within 24 hours of user request.                                       |
| **NFR-005** | Performance               | MCP tool discovery (`tools/list`) < 200 ms p95; draft CRUD < 300 ms p95; publishing endpoint timeout <= 15 s with graceful async state handling.           |
| **NFR-006** | Maintainability           | TypeScript strict mode (`strict: true`), Zod schema validation at all boundaries, >= 80% unit/integration coverage on core domain modules.                 |
| **NFR-007** | Portability               | Self-hostable via Docker Compose + standard PostgreSQL; zero vendor lock-in to proprietary AI SDKs or cloud-only queues.                                   |
| **NFR-008** | Observability             | Structured JSON logging with automatic PII/token redaction, correlation IDs per MCP request, and `/health` + `/ready` endpoints.                           |
| **NFR-009** | Cost Efficiency           | Local development at $0/month; core server requires $0 in external LLM API fees.                                                                           |
| **NFR-010** | Accessibility             | Minimal web UI (onboarding, OAuth, approval page) conforms to WCAG 2.1 AA keyboard navigation and contrast standards.                                      |
