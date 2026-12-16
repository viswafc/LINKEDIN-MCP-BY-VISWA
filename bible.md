# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/phase-3-linkedin-publishing-engine` (PR #3 targeting `main`, unmerged)
- **Current Milestone:** **Phase 3 — Final Quality Verification Complete (`AWAITING LIVE PUBLICATION APPROVAL`)**

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js LTS, npm workspaces (`@linkedin-mcp/shared`, `apps/api`, `apps/web`), Express 5, React 19, Vite, Tailwind CSS, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`postgresql-x64-19` on `127.0.0.1:5432`).
- **Databases:** `linkedin_mcp_dev` & `linkedin_mcp_test` — both migrated to `20261216060000_phase3_publishing_engine`, separated roles (`linkedin_mcp_migrator` for schema, `linkedin_mcp_app` for runtime).
- **Automated Checks:** `npm run check` PASS (`18` test files, `75/75` tests passing), `npm run test:coverage` PASS with enforced thresholds (`96.63%` statements >= `90%`, `85.39%` branches >= `85%`, `97.45%` functions, `97.31%` lines), `npm audit` (`0` vulnerabilities).
- **CI Threshold Enforcement:** `.github/workflows/ci.yml` runs `npm run test:coverage` and Gitleaks `Secret Scan` with `NODE_ENV: test` and `LINKEDIN_LIVE_PUBLISH_ENABLED` unset (`false`).
- **LinkedIn App & OAuth (Gate C PASS):** `CONNECTED` in `linkedin_mcp_dev` with `email`, `openid`, `profile`, `w_member_social` (expires `2027-02-14`, no refresh token). Default `LINKEDIN_API_VERSION=202611` (avoids `202601` Jan 15, 2027 sunset).
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` hard block in `PublishingService`. Zero real LinkedIn posts published.

## 3. What Was Hardened in Phase 3 Final Quality Verification

- **Orchestrator & Security Fixes (`publishing.service.ts`, `server.ts`, `env.ts`):**
  - Persisted `REAUTHORIZATION_REQUIRED` outside the rolled-back reservation transaction on `TOKEN_EXPIRED`.
  - Added startup + replay crash recovery (`reconcileStalePublishing()`) transitioning stale `PUBLISHING`/`STARTED` rows to `OUTCOME_UNKNOWN` without auto-retrying.
  - Added `vault.decrypt()` failure cleanup (`PUBLISHING -> FAILED`) and unexpected-exception handling (`OUTCOME_UNKNOWN`).
  - Blocked live HTTP provider whenever `NODE_ENV === "test"` even if `LINKEDIN_LIVE_PUBLISH_ENABLED=true`.
- **Verification Coverage (`75/75` tests):** Added concurrent same-key & distinct-key `Promise.all` tests, approval/credential expiry tests, scope-loss tests, crash-recovery tests, UI error-banner & navigation tests.

## 4. Next Action (Exact Resume Point)

- **Milestone 3.12 (Awaiting Separate Explicit Owner Approval):**
  1. Owner reviews PR #3 and CI results.
  2. If owner explicitly authorizes one live test post, temporarily set `LINKEDIN_LIVE_PUBLISH_ENABLED=true`, execute one human-approved test post, record `x-restli-id` in `docs/phase-3/20_LIVE_PUBLICATION_VERIFICATION.md`, and immediately revert `LINKEDIN_LIVE_PUBLISH_ENABLED=false`.
  3. Do NOT merge into `main` or start Phase 4 without explicit owner approval.

## 5. Key Commands

- **Full Check:** `npm run check` (`format:check`, `lint`, `typecheck`, `test`, `build`)
- **Coverage (Threshold Enforced):** `npm run test:coverage`
- **Dev Servers:** `npm run dev` (API `:3000`, Web `:5173`)
- **DB Migrate:** `npx prisma migrate status` / `npx prisma migrate deploy`
