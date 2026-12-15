# 17 — Phase 2 & 2.1 Testing Report

**Date:** 2026-12-15  
**Command:** `npm run test:coverage` (Vitest `v4.1.12` against live PostgreSQL 19 `linkedin_mcp_test`)

| Suite                       | Tests  | Result         | Scope                                                                                         |
| --------------------------- | ------ | -------------- | --------------------------------------------------------------------------------------------- |
| `env.test.ts`               | 6      | **PASS**       | Env validation, prod secret & `MCP_REQUIRE_AUTH` rules, `memory` email block, base64 key      |
| `database.test.ts`          | 3      | **PASS**       | DB `not_configured`/`down`, Pino redaction                                                    |
| `credentialVault.test.ts`   | 4      | **PASS**       | AES-256-GCM, tampering, AAD, key rotation, missing key/version                                |
| `linkedinProvider.test.ts`  | 3      | **PASS**       | Official URLs, token/userinfo HTTP, network error, & schema errors                            |
| `securityAndErrors.test.ts` | 6      | **PASS**       | Disabled email adapter, PKCE length, `errorHandler`, null-DB 503s, non-S256 PKCE, logger      |
| `database.live.test.ts`     | 1      | **PASS**       | Live PostgreSQL 19 connection & schema query                                                  |
| `auth.live.test.ts`         | 5      | **PASS**       | Register, Argon2id, verify, login rotation, CSRF, logout-all, disabled/expired, 503 recovery  |
| `linkedin.live.test.ts`     | 3      | **PASS**       | Unconfigured `503`, OAuth state/replay/concurrency, `409` reassign, isolation, reauth, expiry |
| `oauth21.mcp.live.test.ts`  | 3      | **PASS**       | `.well-known`, DCR, PKCE `S256`, concurrent code/refresh, replay revocation, MCP auth & tools |
| `api.test.ts`               | 7      | **PASS**       | Health, system info, CORS, 404, 413, error handler                                            |
| `mcp.test.ts`               | 4      | **PASS**       | Local MCP tools, unauthenticated account/perm checks, Host/Origin 403, prod disable           |
| `LandingPage.test.tsx`      | 3      | **PASS**       | Landing UI, loading/error/refresh states, accessible nav                                      |
| `AuthAndAccount.test.tsx`   | 8      | **PASS**       | Login, register, `<App />` flow, disconnect, grant revoke, `REAUTHORIZATION_REQUIRED`, errors |
| `authApi.test.ts`           | 2      | **PASS**       | `fetchCurrentUser` 200/401, `initiateLinkedInConnect`, HTTP error parsing                     |
| **Total**                   | **58** | **58/58 PASS** | **>96% Stmts / >=85% Branches (verified in Phase 2.1 final run)**                             |
