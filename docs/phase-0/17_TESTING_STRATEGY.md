# 17 — Testing Strategy & Manual Feasibility Experiment

**Verification Date:** 2026-12-15

---

## 1. Test Pyramid & Coverage Scope

| Layer                         | Tools                                | Scope (Mocked vs. Live)                                                                                                                                                                                                                                 |
| ----------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unit Tests**                | Vitest                               | Zod schemas, content hashing, approval invalidation logic, timezone UTC conversion, AES-256-GCM encryption/decryption, capability mapper. (100% Mocked).                                                                                                |
| **Integration Tests**         | Vitest + Supertest + Test PostgreSQL | Full Express + MCP Streamable HTTP endpoints, OAuth 2.1 PKCE/DCR flows, **multi-tenant isolation** (User A vs User B), approval consumption transaction, `pg-boss` job lifecycle & `OUTCOME_UNKNOWN` handling. (LinkedIn HTTP mocked via `msw`/`nock`). |
| **Contract & Protocol Tests** | MCP Inspector + Vitest               | Verify `tools/list` schemas, `structuredContent` against `outputSchema`, `401` + `WWW-Authenticate` headers, `.well-known` metadata.                                                                                                                    |
| **Security & Negative Tests** | Supertest + Vitest                   | Forged `approved=true`, expired/consumed approval replay, SQLi/XSS payloads, cross-tenant IDOR, rate-limit `429` handling.                                                                                                                              |
| **Live Provider Validation**  | Manual / Staging                     | End-to-end test against real LinkedIn Developer App + real AI client (Claude/Cursor). **Executed only with explicit owner authorization.**                                                                                                              |

---

## 2. Minimal Manual Feasibility Experiment (Pre-Phase 2 Gate)

Before investing in full UI and scheduling, execute this **4-step manual validation** (post-Phase 0, upon owner approval):

1. **App & Scopes:** Owner creates LinkedIn Developer App (per `20_MANUAL_SETUP_CHECKLIST.md`), enables _Sign In with LinkedIn using OpenID Connect_ and _Share on LinkedIn_, and verifies `openid`, `profile`, `email`, `w_member_social` appear in the Auth tab.
2. **OAuth & Identity:** Complete 3-legged OAuth locally via `.env` (never committed to Git or pasted in chat) and call `GET https://api.linkedin.com/v2/userinfo` to retrieve `sub`.
3. **Verified Text Post:** Call `POST https://api.linkedin.com/rest/posts` with `LinkedIn-Version` and `X-Restli-Protocol-Version: 2.0.0` to publish a test post (visibility `CONNECTIONS` or `PUBLIC`), and confirm HTTP `201` + `x-restli-id` URN.
4. **MCP Client Smoke Test:** Connect **MCP Inspector** and **Claude / Cursor** over `cloudflared` HTTPS tunnel using OAuth 2.1 and execute `get_account_info` -> `create_draft` -> `request_publication_approval` -> `publish_post`.
