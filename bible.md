# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/phase-3-linkedin-publishing-engine` (branched from `main` @ `fe36f8e`)
- **Current Milestone:** **Phase 3 — Real LinkedIn Publishing Engine (`IMPLEMENTATION COMPLETE — LIVE VERIFICATION PENDING`)**

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js LTS, npm workspaces (`@linkedin-mcp/shared`, `apps/api`, `apps/web`), Express 5, React 19, Vite, Tailwind CSS, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`postgresql-x64-19` on `127.0.0.1:5432`).
- **Databases:** `linkedin_mcp_dev` & `linkedin_mcp_test` — both migrated to `20261216060000_phase3_publishing_engine`, separated roles (`linkedin_mcp_migrator` for schema, `linkedin_mcp_app` for runtime).
- **Automated Checks:** `npm run check` PASS (`18` test files, `70/70` tests passing), `npm run test:coverage` (`91.74%` statements, `78.27%` branches, `93.24%` functions, `92.82%` lines), `npm audit` (`0` vulnerabilities).
- **LinkedIn App & OAuth (Gate C PASS):** `CONNECTED` in `linkedin_mcp_dev` with `email`, `openid`, `profile`, `w_member_social` (expires `2027-02-14`, no refresh token).
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (live `POST https://api.linkedin.com/rest/posts` blocked with `403 CAPABILITY_UNAVAILABLE`). Zero real LinkedIn posts published.

## 3. What Was Built in Phase 3

- **Database (`prisma/schema.prisma`):** `PostDraft`, `PostDraftVersion` (immutable + SHA-256 `contentHash`), `PublicationApproval` (TTL + explicit confirmation + auto-revocation on edit), `Publication`, `PublicationAttempt`, `IdempotencyRecord`.
- **Backend (`apps/api/src/modules/`):**
  - `drafts/` — create, list, get, edit (`expectedVersionCount` optimistic lock), versions, restore, archive, delete.
  - `previews/` — exact preview + 3,000-char validation + `CONNECTED` & `w_member_social` check.
  - `approvals/` — explicit confirmation, TTL, atomic single-use consumption, revocation.
  - `publishing/` — `canonicalIntent.ts`, `contentValidator.ts`, `publicationStateMachine.ts`, `publishing.service.ts` (idempotency + `OUTCOME_UNKNOWN` non-retry), `publishing.routes.ts`.
  - `linkedin/linkedinPublishingProvider.ts` — official `POST https://api.linkedin.com/rest/posts` adapter.
- **Frontend (`apps/web/src/pages/PublishingPage.tsx`):** Drafts sidebar, editor with `3000`-char counter, exact preview, explicit approval modal, publication history.
- **Docs (`docs/phase-3/`):** Research, architecture diagrams, security/approval gateway, API reference, testing report, and Milestone 3.12 live verification proposal.

## 4. Next Action (Exact Resume Point)

- **Milestone 3.12 (Awaiting Separate Explicit Owner Approval):**
  1. Owner reviews Phase 3 PR and CI results.
  2. If owner explicitly authorizes a single live test post, temporarily set `LINKEDIN_LIVE_PUBLISH_ENABLED=true`, execute one human-approved test post, record `x-restli-id` in `docs/phase-3/20_LIVE_PUBLICATION_VERIFICATION.md`, and immediately revert `LINKEDIN_LIVE_PUBLISH_ENABLED=false`.
  3. Do NOT merge into `main` or start Phase 4 without explicit owner approval.

## 5. Key Commands

- **Full Check:** `npm run check` (`format:check`, `lint`, `typecheck`, `test`, `build`)
- **Coverage:** `npm run test:coverage`
- **Dev Servers:** `npm run dev` (API `:3000`, Web `:5173`)
- **DB Migrate:** `npx prisma migrate status` / `npx prisma migrate deploy`
