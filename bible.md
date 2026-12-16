# LINKEDIN MCP BY VISWA — Project Bible

> **Quick Context:** Read this file at the start of every session to know the exact current state, architecture, constraints, and next action. Update it after every completed milestone.

## 1. Identity & Repo

- **Project:** LINKEDIN MCP BY VISWA — _"Connect once. Manage through any compatible AI."_
- **Owner:** VISWA AG (`viswafc`) | **License:** MIT (`LICENSE`)
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`
- **Current Branch:** `feat/phase-5-ai-platform-integration` (stacked on `feat/phase-4-universal-mcp-server` @ `e6ba41e`)
- **Current Milestone:** **Phase 5 — AI Platform Interoperability (`IN VERIFICATION — PROCEEDING TO PHASE 6`)**

## 2. Live Environment & Verified Baseline

- **Runtime:** Windows 11, Node.js LTS, npm workspaces, Express 5, React 19, Prisma 7 (`v7.10.1`), PostgreSQL 19.0 (`127.0.0.1:5432`).
- **Safety Gate:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` + `NODE_ENV=test` guard; external public MCP remains disabled (`127.0.0.1` / `localhost` only). Zero real LinkedIn posts published or scheduled.

## 3. Completed Work Across Phases

- **Phase 0–2 (Gate C PASS on `main` @ `fe36f8e`)**
- **Phase 3 (PR #3 @ `7d3aa7f`, CI PASS, awaiting owner Milestone 3.12 approval)**
- **Phase 4 (PR #4 @ `e6ba41e`, CI PASS):** `16`-tool MCP server + hardened OAuth 2.1.
- **Phase 5 (`feat/phase-5-ai-platform-integration`):** `GET /api/v1/system/integrations`, `GET /api/v1/openapi.json`, compatibility matrix (Cursor, VS Code, Gemini CLI/API/Consumer, Claude, ChatGPT), client templates (`docs/phase-5/examples/`).

## 4. Pending Owner Approvals & Next Action

- **Owner Approval Required:** Milestone 3.12 single live LinkedIn text post test; merging PR #3 / PR #4 / PR #5 into `main`; public MCP HTTPS deployment.
- **Autonomous Next Step:** Verify Phase 5 CI -> execute **Phase 6 (Persistent Scheduling & Media Publishing Architecture + Mocked Tests)**.

## 5. Key Commands

- **Full Check:** `npm run check` | **Coverage (90/85% Enforced):** `npm run test:coverage` | **Audit:** `npm audit`
