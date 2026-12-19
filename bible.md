# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/cloud-product-delivery` (branched from `main` @ `cf40e5f`; PRs `#3`–`#12` merged)
- **Current Milestone:** **Cloud Product Delivery (`v1.0.0-rc.1`)** (Real LinkedIn Image API, S3/R2 object storage, 25 MCP tools, `INSTALL.md`, `render.yaml`, `RELEASE_READINESS.md`; `LINKEDIN_LIVE_PUBLISH_ENABLED=false`)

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
- **Cloud Delivery & Chat-Native Upgrade (`main`):** Deployed on Render Free (`https://linkedin-mcp-by-viswa-api.onrender.com`) + Neon PostgreSQL (`morning-dust-76631887`, 7 migrations applied) + Backblaze B2 (`linkedin-mcp-by-viswa-media`, private, `$0.00` caps) + Resend HTTPS API. Added `_meta["openai/fileParams"]` (`imageFile`) + `sharp` WebP->PNG conversion, `PublishingAuthorizationMode` (`REVIEW`, `DIRECT`, `DRAFT_ONLY`), `get_publishing_policy`, `disable_direct_publishing`, and `create_and_publish_post` (`28` total MCP tools).

## 4. Pending Owner Approvals & Next Action

- **Owner Approval Required:** Switching `AI Publishing Mode` to `DIRECT` in `/account` (if one-step chat publishing is desired) and approving 1 live image publication before tagging `v1.0.0`.
- **Next Action for Owner:** Test `create_and_publish_post` with a chat-uploaded image in ChatGPT/Claude against `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`.

## 5. Key Commands

- **Diagnostics:** `npm run doctor` | **Quick Check:** `npm run check` | **Full Milestone Gate:** `npm run verify:milestone` | **Preflight:** `node scripts/deploy-preflight.mjs`

## 6. Permanent Development Workflow

- **Milestone-Based Execution:** Group related objectives into major milestones; run targeted unit/integration checks during implementation and reserve the full suite (`format`, `lint`, `typecheck`, `test:coverage`, `test:e2e`, `npm audit`, `build`) for major milestone completion.
- **Security & Approval Gates:** Security-sensitive changes receive immediate targeted security tests. Never skip tests, weaken assertions, expose public MCP prematurely, or enable `LINKEDIN_LIVE_PUBLISH_ENABLED=true` without explicit owner approval.

## 7. Permanent Development Rule — Delivery First, Risk-Based Verification

- **Eliminate Unnecessary Testing:** Do not run the full test suite or coverage after every edit; do not write tests solely to inflate coverage; do not duplicate locally checks already enforced by GitHub CI when no relevant code changed.
- **Risk-Based Verification:** Match verification scope to the change (docs -> link/content check; UI -> visual browser check; minor code -> targeted tests; feature/security/DB -> affected functionality, migration integrity, and security verification; reserve full `verify:milestone` for major architectural changes, regressions, and final release acceptance).
- **Prioritize Delivery & Optimize Execution:** Focus on requested features and confirmed blockers; batch edits, reuse builds/evidence, run independent tasks concurrently, and report only objective, status, completed work, blockers, deployment status, and required owner actions.
- **Preserve Safety & Integrity:** Never compromise user data, auth/authz, credential security, production stability, migration safety, or publishing accuracy, and never claim unverified results.

## 8. Permanent Rule — Google Site Verification Asset

- **Immutable Verification File:** `apps/web/public/google2548e70c21f4478b.html` (serving `https://linkedin-mcp-by-viswa-api.onrender.com/google2548e70c21f4478b.html` with exact contents `google-site-verification: google2548e70c21f4478b.html`) MUST NOT be modified, renamed, wrapped in another HTML document, intercepted by SPA fallback, gated behind authentication, or removed without explicit owner authorization.
- **Preservation Across Redesigns & Cleanup:** Any future frontend redesign, Vite build change, Express static-serving change, or asset cleanup must preserve `apps/web/public/google2548e70c21f4478b.html` verbatim in both source and production `dist` output.
