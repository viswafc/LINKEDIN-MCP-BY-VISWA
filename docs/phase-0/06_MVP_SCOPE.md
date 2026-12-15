# 06 — MVP Scope & Acceptance Criteria

**Verification Date:** 2026-12-15

---

## 1. MVP Objective

Deliver the smallest production-grade, security-hardened release that proves the end-to-end value proposition: **a user connects their LinkedIn account once via a minimal web control plane, authorizes an AI assistant via OAuth 2.1, drafts and previews a post in conversation, approves the exact content via a human-controlled approval gate, and publishes a verified text/article post to their personal LinkedIn profile.**

---

## 2. In-Scope for MVP (Phases 1–5)

| #   | Capability                                       | Requirement IDs | Notes                                                                                                            |
| --- | ------------------------------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | User registration, login & secure session        | FR-001, NFR-001 | Minimal web UI (React + Tailwind)                                                                                |
| 2   | LinkedIn OAuth 2.0 / OIDC connection             | FR-002          | Scopes: `openid`, `profile`, `email`, `w_member_social`                                                          |
| 3   | Authenticated remote MCP endpoint                | FR-003, NFR-001 | Streamable HTTP (`/mcp`) + OAuth 2.1 + PKCE + `.well-known` discovery                                            |
| 4   | LinkedIn permission & capability discovery       | FR-004          | `get_account_info`, `check_permissions`                                                                          |
| 5   | Draft creation, editing, listing & deletion      | FR-007          | Versioned drafts in PostgreSQL (`create_draft`, `update_draft`, `list_drafts`, `delete_draft`)                   |
| 6   | Post preview                                     | FR-008          | `preview_post` (character count, fold warning, target account)                                                   |
| 7   | Explicit human publication approval              | FR-009          | `request_publication_approval` + server-bound approval page; no `approved=true` bypass                           |
| 8   | Verified personal-profile text & link publishing | FR-010, NFR-003 | `POST https://api.linkedin.com/rest/posts` with idempotency & `OUTCOME_UNKNOWN` handling                         |
| 9   | Publishing history                               | FR-013          | `get_publishing_history` (application-recorded attempts & verified LinkedIn URNs)                                |
| 10  | Account disconnection & data deletion            | FR-006, NFR-004 | `disconnect_linkedin` + web UI disconnect/purge                                                                  |
| 11  | Verified AI client integration                   | NFR-007         | At least 1 end-to-end tested client (**Claude Free/Pro Custom Connector** or **Cursor/VS Code**) + MCP Inspector |

---

## 3. Explicitly Deferred to Post-MVP (Phases 6–8)

- **Media uploads & publishing** (images, multi-image, videos, documents) — Phase 6.
- **Persistent scheduling, rescheduling, cancellation & content calendar** (`pg-boss` worker) — Phase 6.
- **User preferences & redacted activity logs** — Phase 6.
- **Post deletion (`delete_post`), comments & reactions** — Phase 6.
- **Multiple LinkedIn accounts & Organization Pages** (`w_organization_social` gated on Community Management API approval) — Phase 7/8.
- **Analytics (`get_post_analytics`)** — Gated on `r_member_social` / `r_organization_social` approval; disabled by default.
- **Public directory submissions** (ChatGPT App Directory, Claude Connector Directory) — Phase 8.

---

## 4. MVP Acceptance Criteria

1. **Auth Isolation:** An unauthenticated request to `/mcp` returns `401 Unauthorized` with `WWW-Authenticate` pointing to `/.well-known/oauth-protected-resource`.
2. **Token Confidentiality:** LinkedIn `access_token` is encrypted with AES-256-GCM in PostgreSQL and never appears in any MCP response, REST response, or log line.
3. **Approval Integrity:** Calling `publish_post` without a valid, unexpired, version-matched `approval_id` fails with `APPROVAL_REQUIRED` or `APPROVAL_INVALIDATED`. Editing a draft after approval automatically invalidates the prior approval.
4. **Verified Publishing:** Approving and publishing a draft results in HTTP `201` from `https://api.linkedin.com/rest/posts` and persists the returned `urn:li:share:...` / `urn:li:ugcPost:...` in `published_posts`.
5. **Tenant Isolation:** Automated integration tests confirm User A cannot read, update, approve, or publish User B's drafts or accounts.
6. **Client Interoperability:** At least one remote MCP client (Claude or Cursor/VS Code) completes OAuth 2.1 discovery, lists tools, creates a draft, triggers approval, and publishes a test post.
