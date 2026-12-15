# 17 — Phase 2 Testing Report

**Date:** 2026-12-15  
**Command:** `npm run test:coverage` (Vitest `v4.1.12` against live PostgreSQL 19 `linkedin_mcp_test`)

| Suite                      | Tests  | Result         | Scope                                                                                       |
| -------------------------- | ------ | -------------- | ------------------------------------------------------------------------------------------- |
| `env.test.ts`              | 5      | **PASS**       | Env validation, prod secret & `MCP_REQUIRE_AUTH` rules                                      |
| `database.test.ts`         | 3      | **PASS**       | DB `not_configured`/`down`, Pino redaction                                                  |
| `credentialVault.test.ts`  | 3      | **PASS**       | AES-256-GCM, tampering, AAD, key rotation                                                   |
| `linkedinProvider.test.ts` | 3      | **PASS**       | Official URLs, token/userinfo HTTP & schema errors                                          |
| `database.live.test.ts`    | 1      | **PASS**       | Live PostgreSQL 19 connection & schema query                                                |
| `auth.live.test.ts`        | 2      | **PASS**       | Register, Argon2id, verify, login rotation, CSRF, password reset                            |
| `linkedin.live.test.ts`    | 2      | **PASS**       | Unconfigured `503`, OAuth state/replay/hijack, `409` reassign, isolation, disconnect        |
| `oauth21.mcp.live.test.ts` | 1      | **PASS**       | `.well-known`, DCR, PKCE `S256`, `401` challenge, MCP tools, refresh rotation, grant revoke |
| `api.test.ts`              | 7      | **PASS**       | Health, system info, CORS, 404, 413, error handler                                          |
| `mcp.test.ts`              | 4      | **PASS**       | Local MCP tools, invalid/unknown tools, Host/Origin 403, prod disable                       |
| `LandingPage.test.tsx`     | 3      | **PASS**       | Landing UI, loading/error/refresh states, accessible nav                                    |
| `AuthAndAccount.test.tsx`  | 3      | **PASS**       | Login error, registration, config unavailable, disconnect confirm, grant revoke             |
| **Total**                  | **37** | **37/37 PASS** | **87.67% Stmts / 72.47% Branches / 88.88% Funcs / 89.35% Lines**                            |
