# 10 — Authentication & Authorization Design

**Verification Date:** 2026-12-15

---

## 1. Dual-Boundary Architecture

The system enforces a strict **two-boundary OAuth design** so AI clients never touch LinkedIn credentials:

1. **Boundary A — MCP Client <-> Server (OAuth 2.1 Authorization Server + Resource Server):**
   - **Resource Server:** `/mcp` and `/api/v1/*` validate Bearer tokens (`RFC 6750`).
   - **Discovery Endpoints:**
     - `GET /.well-known/oauth-protected-resource` (`RFC 9728`) — declares `resource` URI, `authorization_servers`, and `scopes_supported`.
     - `GET /.well-known/oauth-authorization-server` (`RFC 8414`) — declares `authorization_endpoint`, `token_endpoint`, `registration_endpoint`, `code_challenge_methods_supported: ["S256"]`.
   - **Client Onboarding:** Supports Dynamic Client Registration (`RFC 7591`) for Claude/Cursor/VS Code, Client ID Metadata Documents (CIMD) for ChatGPT, and static pre-registered clients.
   - **Token Validation:** Every `/mcp` request validates signature, `iss`, `aud` (`RFC 8707` Resource Indicator matching our `/mcp` URL), `exp`, and `revoked_at` in `authorization_grants`.
   - **Lifetimes:** MCP Access Token: **15–60 minutes**; MCP Refresh Token: **30 days** (rotating on use).

2. **Boundary B — Server <-> LinkedIn (OAuth 2.0 / OIDC Confidential Client):**
   - **Scopes:** `openid profile email w_member_social` (MVP).
   - **CSRF & Replay Protection:** Cryptographic random `state` (bound to user session) and `nonce` (validated in OIDC `id_token`).
   - **Token Storage:** LinkedIn 60-day `access_token` is encrypted with **AES-256-GCM** using a server-side master key (or KMS envelope key) and stored in `encrypted_credentials`.
   - **60-Day Expiry Handling:** Because LinkedIn does not issue refresh tokens to standard apps, the server tracks `expires_at`, warns users at T-7 days, and transitions expired accounts to `EXPIRED` / `REAUTHORIZATION_REQUIRED` cleanly.

---

## 2. Multi-Tenant & Object-Level Authorization

- Every authenticated MCP token resolves to a single `user_id` (`sub` claim).
- No tool accepts `user_id` as an input parameter.
- Every database query filters by `user_id` at the repository layer.
- Attempting to access another user's `draft_id`, `approval_id`, or `linked_account_id` returns a generic `NOT_FOUND` / `FORBIDDEN` without leaking existence.
