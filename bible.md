# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/production-infrastructure-readiness` (stacked on PR #9 `feat/production-authorization-upgrade`)
- **Current Milestone:** **Production Infrastructure & Deployment Readiness Implemented** (OAuth concurrency + browser consent, SMTP/webhook email retries, `PRODUCTION_DEPLOYMENT_PLAN.md`, `.env.production.example`, `deploy-preflight.mjs`)

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js (`v26.7.0`), npm workspaces, Express 5, React 19, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`127.0.0.1:5432`), Playwright Chromium + `@axe-core/playwright`.
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` guard; external public MCP disabled (`127.0.0.1` / `localhost` only). Zero real LinkedIn posts published, scheduled, or uploaded.
- **Diagnostics:** `npm run doctor` (`8/8` checks pass); `npm run test:e2e` runs Chromium E2E + Axe accessibility suite (`docs/qa/QA_MATRICES.md`, `FINAL_INTEGRATION_AUDIT.md`).

## 3. Completed Work Across Phases

- **Phase 0–2 (`main` @ `fe36f8e`):** Foundation, auth, encrypted vault, live Gate C OAuth (`openid`, `profile`, `email`, `w_member_social`).
- **Phase 3 (PR #3 @ `7d3aa7f`, CI PASS):** Immutable drafts, exact preview, SHA-256 human approval, idempotent publishing engine, Milestone 3.12 live text post verified (`urn:li:share:7538906752449277952`).
- **Phase 4 (PR #4 @ `e6ba41e`, CI PASS):** OAuth 2.1 PKCE + authenticated Streamable HTTP MCP server (`21` total tools as of Phase 6).
- **Phase 5 (PR #5 @ `fcecd29`, CI PASS):** Integrations catalog, client config generator, OpenAPI 3.1 spec.
- **Phase 6 (PR #6 @ `8c1648f`, CI PASS):** Persistent scheduling with execution leases & crash reconciliation, durable scheduling approval binding, mocked Image/Video/Document pipeline + draft attachment, full Light/Dark React product UI (`IntegrationsPage`, `CalendarAndMediaPage`, `AccountPage` deletion).
- **Phase 7 (PR #7 @ `453ec8a`, CI PASS):** Production non-root `Dockerfile`, `docker-compose.prod.yml`, `deploy/nginx.conf`, `/system/metrics`, webhook email adapter, key-rotation & prod env tests (`Docker runtime NOT RUN`).
- **Phase 8 (`feat/phase-8-public-distribution`):** `npm run setup`, `npm run doctor`, `CHANGELOG.md`, `PROJECT_STATUS.md`, `.github` templates, `docs/phase-8/`, Playwright + Axe browser E2E (`npm run test:e2e`), `FINAL_INTEGRATION_AUDIT.md`, `docs/qa/QA_MATRICES.md` (fixed WCAG 2.5.3 theme toggle & `datetime-local` UTC offset bug).

- **Phase 4 (`feat/production-authorization-upgrade`):** Upgraded OAuth 2.1 AS to asymmetric `RS256`/`ES256` signing, AES-256-GCM encrypted `OAuthSigningKey` store, `/.well-known/jwks.json`, key rotation, RFC 7009 `/oauth/revoke`, strict redirect URI & production fail-closed checks.

## 4. Pending Owner Approvals & Next Action

- **Owner Approval Required:** Merging `feat/production-authorization-upgrade` PR into `main`; future Docker runtime check on Docker host, production email provider setup, and public HTTPS deploy & `v1.0.0` release.
- **Next Action for Owner:** Review the `feat/production-authorization-upgrade` PR and merge into `main` when ready.

## 5. Key Commands

- **Diagnostics:** `npm run doctor` | **Check:** `npm run check` | **Coverage (90/85%):** `npm run test:coverage` | **E2E:** `npm run test:e2e` | **Audit:** `npm audit` | **Preflight:** `node scripts/deploy-preflight.mjs`

## 6. Permanent Development Workflow

- **Milestone-Based Execution:** Group related objectives into major milestones; run targeted unit/integration checks during implementation and reserve the full suite (`format`, `lint`, `typecheck`, `test:coverage`, `test:e2e`, `npm audit`, `build`) for major milestone completion.
- **Security & Approval Gates:** Security-sensitive changes receive immediate targeted security tests. Never skip tests, weaken assertions, expose public MCP prematurely, or enable `LINKEDIN_LIVE_PUBLISH_ENABLED=true` without explicit owner approval.
