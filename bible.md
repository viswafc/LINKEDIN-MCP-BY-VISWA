# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/phase-6-advanced-content-management` (stacked on `feat/phase-5-ai-platform-integration` @ `fcecd29`)
- **Current Milestone:** **Phase 6 — Advanced Content Management (`LOCALLY COMPLETE & MOCK-VERIFIED; AWAITING OWNER LIVE APPROVALS & PR MERGE`)**

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js LTS, npm workspaces, Express 5, React 19, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`127.0.0.1:5432`).
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` guard; external public MCP remains disabled (`127.0.0.1` / `localhost` only). Zero real LinkedIn posts published, scheduled, or uploaded.
- **Latest Verification:** `21` test files, `80/80` tests PASS (`97.06%` statements, `85.35%` branches), `npm run build` PASS, `npm audit` `0` vulnerabilities.

## 3. Completed Work Across Phases

- **Phase 0–2 (Gate C PASS on `main` @ `fe36f8e`)**
- **Phase 3 (PR #3 @ `7d3aa7f`, CI PASS):** Draft versioning, exact previews, human approval gateway, idempotent publishing engine (awaiting owner Milestone 3.12 approval).
- **Phase 4 (PR #4 @ `e6ba41e`, CI PASS):** Hardened OAuth 2.1 + authenticated MCP server (`16` tools, `linkedin://capabilities`).
- **Phase 5 (PR #5 @ `fcecd29`, CI PASS):** `GET /api/v1/system/integrations`, `GET /api/v1/openapi.json`, compatibility matrix & client config templates (`docs/phase-5/`).
- **Phase 6 (`feat/phase-6-advanced-content-management`):** Prisma migration `20261216080000_phase6_scheduling_and_media`, persistent scheduling (`SCHEDULED -> PROCESSING -> COMPLETED/FAILED/CANCELLED`), IANA timezones, draft-edit auto-cancel, mocked Image/Video/Document upload architecture (`/api/v1/media/*`), **21 total MCP tools** (`schedule:manage` scope), `docs/phase-6/`.

## 4. Pending Owner Approvals & Next Action

- **Owner Approval Required:** Milestone 3.12 single live LinkedIn text post test; merging stacked PRs (#3 -> #4 -> #5 -> #6) into `main`; future HTTPS deployment & live media/scheduling activation.
- **Next Action for Owner:** Review `AUTONOMOUS_SESSION_REPORT.md` and approve Milestone 3.12 live publish test or stacked PR merges.

## 5. Key Commands

- **Full Check:** `npm run check` | **Coverage (90/85% Enforced):** `npm run test:coverage` | **Audit:** `npm audit`
