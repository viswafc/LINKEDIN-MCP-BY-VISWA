# 10 — Testing Report

**Date:** 2026-12-15  
**Runner:** Vitest `v4.1.12` (Coverage via `@vitest/coverage-v8`)

## Executed Automated Checks

| Suite / Check             | Command                 | Result                                               | Scope                                                                                                                      |
| ------------------------- | ----------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `api` unit tests          | `npm run test:coverage` | **8 passed** (5 `env.test.ts`, 3 `database.test.ts`) | Env validation, prod safety rules, secret-safe errors, DB not_configured/down, Pino redaction                              |
| `api` REST integration    | `npm run test:coverage` | **6 passed** (`api.test.ts`)                         | `/health/live`, `/health/ready` (200/503), `/api/v1/system/info`, 404, CORS 403, body limit 413                            |
| `api` MCP integration     | `npm run test:coverage` | **4 passed** (`mcp.test.ts`)                         | Streamable HTTP client init, `tools/list`, tool execution, invalid/unknown tools, Host/Origin 403, `MCP_ENABLED=false` 404 |
| `web` UI tests            | `npm run test:coverage` | **2 passed** (`LandingPage.test.tsx`)                | Loading state, accessible nav, live connectivity, error alert, no fake login/connect buttons                               |
| **Total Automated Tests** | `npm run test:coverage` | **20 passed, 0 failed, 0 skipped**                   | **91.75% Stmts / 92.14% Lines**                                                                                            |
| TypeScript check          | `npm run typecheck`     | **PASS**                                             | `shared`, `api`, `web`                                                                                                     |
| ESLint                    | `npm run lint`          | **PASS**                                             | Zero errors/warnings                                                                                                       |
| Production Build          | `npm run build`         | **PASS**                                             | `tsc` + `vite build`                                                                                                       |

## NOT RUN (Environment Limitations)

- **Live PostgreSQL Integration & `prisma migrate deploy`:** **NOT RUN** locally (PostgreSQL and Docker are not installed on this Windows host). Covered by CI workflow against `postgres:16-alpine`.
- **Docker Compose Runtime (`docker compose up`):** **NOT RUN** locally (Docker is not installed).
- **Remote GitHub Actions CI:** **NOT RUN** (nothing pushed to remote).
