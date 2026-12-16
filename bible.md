# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/phase-4-universal-mcp-server` (stacked on `feat/phase-3-linkedin-publishing-engine` @ `7d3aa7f`)
- **Current Milestone:** **Phase 4 — Universal MCP Server (`LOCAL & MOCKED E2E VERIFIED — CONTINUING AUTONOMOUSLY TO PHASE 5`)**

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js LTS, npm workspaces (`@linkedin-mcp/shared`, `apps/api`, `apps/web`), Express 5, React 19, Vite, Tailwind CSS, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`postgresql-x64-19` on `127.0.0.1:5432`).
- **Automated Checks:** `npm run check` PASS (`19` test files, `76/76` tests passing), `npm run test:coverage` PASS (`96.89%` statements >= `90%`, `85.38%` branches >= `85%`), `npm audit` (`0` vulnerabilities).
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` guard; external public MCP remains disabled (`127.0.0.1` / `localhost` only). Zero real LinkedIn posts published.

## 3. Completed Work Across Phases

- **Phase 0–2 (Gate C PASS on `main` @ `fe36f8e`):** PostgreSQL 19.0 isolated DBs, Argon2id auth, CSRF, AES-256-GCM vault, live LinkedIn OAuth (`CONNECTED`, `w_member_social`).
- **Phase 3 (PR #3 @ `7d3aa7f`, CI PASS, awaiting owner Milestone 3.12 live post approval):** Drafts, immutable versions, previews, human approval gateway, atomic idempotency, crash recovery (`reconcileStalePublishing`), official `/rest/posts` (`202611`) adapter, `PublishingPage` UI.
- **Phase 4 (`feat/phase-4-universal-mcp-server`):** Full `16`-tool MCP Streamable HTTP suite + `linkedin://capabilities` resource, least-privilege OAuth 2.1 scopes (`account:*`, `draft:*`, `publish:request`, `publish:execute`), JWT-grant intersection, `GET /oauth/authorize` consent metadata, and E2E approval-bypass/tenant-isolation verification.

## 4. Pending Owner Approvals & Next Action

- **Owner Approval Required:** Milestone 3.12 single live LinkedIn text post test; merging PR #3 / stacked PRs into `main`; public MCP deployment.
- **Autonomous Next Step:** Push Phase 4 PR -> verify CI -> execute **Phase 5 (AI Platform Interoperability)** -> **Phase 6 (Advanced Content Management architecture & mocked workflows)**.

## 5. Key Commands

- **Full Check:** `npm run check` | **Coverage (90/85% Enforced):** `npm run test:coverage` | **Audit:** `npm audit`
