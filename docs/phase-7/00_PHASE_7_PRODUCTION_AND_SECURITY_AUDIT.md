# Phase 7 — Production Readiness, Security Audit & Performance Baseline

**Audit Date:** December 16, 2026  
**Branch:** `feat/phase-7-production-readiness`  
**Docker Runtime Status:** `NOT RUN` (Docker Engine not installed locally; container configs and nginx proxy verified statically)

---

## 1. Security Audit Matrix

| Domain                  | Control Verified                                                                             | Evidence / Module                                                       | Residual Risk & Notes                                                          |
| ----------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Application Auth        | Argon2id password hashing + session token SHA-256 hashing                                    | `cryptoTokens.ts`, `auth.service.ts`                                    | Email delivery defaults to `disabled`; webhook mode ready                      |
| OAuth 2.1 (MCP)         | PKCE S256, single-use codes, refresh token rotation, scope allowlist + DB grant intersection | `oauth21.service.ts`, `oauth21.routes.ts`                               | Kept local-only until public HTTPS deployment                                  |
| Credential Vault        | AES-256-GCM + AAD (`userId\|accountId\|keyVersion`), never returned in API/MCP               | `credentialVault.ts`, `phase7Production.test.ts`                        | Single-key migration uses `CREDENTIAL_ENCRYPTION_KEY_VERSION` rotation runbook |
| Session & CSRF          | `httpOnly`, `sameSite=lax`, `secure` in prod, constant-time `x-csrf-token`                   | `auth.routes.ts`, `requireAuth.ts`                                      | Protected by `SESSION_IDLE_TIMEOUT_MS` & absolute expiry                       |
| XSS / SSRF / SQLi       | Prisma parameterized queries, HTML entity escaping, static URL host validation               | `database.ts`, `oauth21.routes.ts`, `mcpServer.ts`                      | Safe against SQLi/XSS; CORS allowlisted                                        |
| File Upload Validation  | Strict MIME & max-byte bounds + SHA-256 checksum metadata                                    | `media.service.ts`                                                      | Live binary transfer blocked unless `LINKEDIN_LIVE_PUBLISH_ENABLED=true`       |
| Rate Limiting           | `express-rate-limit` on global API, auth, DCR, token, & publish endpoints                    | `app.ts`, `auth.routes.ts`, `oauth21.routes.ts`, `publishing.routes.ts` | Configurable per environment                                                   |
| Multi-Tenant Isolation  | Every query scoped by `ownerUserId` / `userId`; cross-tenant returns `404`                   | `draft.service.ts`, `scheduling.service.ts`, `media.service.ts`         | Verified in live integration tests                                             |
| Publishing & Scheduling | Immutable `contentHash` + explicit human approval bound to execution window                  | `approval.service.ts`, `scheduling.service.ts`, `publishing.service.ts` | Draft edit or LinkedIn disconnect auto-cancels active schedules                |
| Background Worker       | Atomic `SCHEDULED -> PROCESSING` claim + `leaseExpiresAt` recovery                           | `scheduling.service.ts`, `server.ts`                                    | Disabled in `NODE_ENV=test` (`SCHEDULER_POLL_MS=0`)                            |
| Supply Chain & Secrets  | `npm audit` `0 vulnerabilities`; `gitleaks` CI `pass`                                        | `package-lock.json`, `.github/workflows/ci.yml`                         | Checked every PR                                                               |

---

## 2. Infrastructure, Reverse Proxy & Observability

- **Containerization:** [Dockerfile](../../Dockerfile) builds a multi-stage non-root `node:22-alpine` (`appuser`) API image with production-only dependencies (`--omit=dev`), baked Prisma client, `HEALTHCHECK`, and unprivileged `nginx:1.27-alpine` web server.
- **Production Overlay:** [docker-compose.prod.yml](../../docker-compose.prod.yml) adds CPU/memory caps, `no-new-privileges:true`, read-only API filesystem, Postgres pool sizing (`connection_limit=20&pool_timeout=15`), and production fail-closed checks.
- **HTTPS Reverse Proxy:** [deploy/nginx.conf](../../deploy/nginx.conf) enforces TLS 1.2/1.3, HSTS, rate limiting, and `proxy_buffering off` on `/mcp` and `/.well-known/*`.
- **Observability:** `GET /api/v1/system/metrics` exposes privacy-safe operational counters (DB readiness latency, publication success/failure counts, pending/failed schedules, ready media counts) with zero PII or tokens.

---

## 3. Performance & Resource Baseline

- **Frontend Bundle (measured `vite build` output):** `dist/assets/index-*.js` ~`360 kB` raw (~`106 kB` gzip), `dist/assets/index-*.css` ~`17 kB` raw.
- **Database Indexes Verified:** Composite indexes on `(ownerUserId, status, updatedAt)`, `(status, scheduledForUtc)`, `(status, leaseExpiresAt)`, `(status, createdAt)`, `(userId, createdAt)` and bounded `take` pagination (`20–100` rows).
- **Worker Memory Footprint:** `SCHEDULER_POLL_MS=30000` fetches at most 20 due rows per tick, avoiding unbounded batch scans.
