# LINKEDIN MCP BY VISWA — `bible.md`

> **Purpose:** Single-file live project state for instant session startup. Read this first on every prompt and update it at the end of every prompt.

---

## 1. Identity & Working Rules

- **Project:** `LINKEDIN MCP BY VISWA` — _"Connect once. Manage through any compatible AI."_
- **Repo:** `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git` (Local: `f:\FREAKY\ANTI_PROJECTS\LINKEDINMCP\LINKEDIN-MCP-BY-VISWA`)
- **License:** MIT (`Copyright (c) 2026 VISWA AG`)
- **Git Rule (Owner):** Push all verified phase work directly to `main` (keep everything in `main`; do not leave separate feature branches).
- **Security Rules:** Never print/commit `.env` secrets or tokens; never publish real LinkedIn posts without explicit phase/user authorization; keep external public MCP disabled (`MCP_ALLOWED_HOSTS=127.0.0.1,localhost`).

---

## 2. Current Status (Last Updated: 2026-12-16)

- **Active Branch / Commit:** `main` @ `067ded7` (in sync with `origin/main`)
- **Current Milestone:** **Phase 2 / 2.1 + Gate C** -> **COMPLETE** (Ready for Phase 3 upon owner authorization)
- **Completed Phases:**
  - **Phase 0:** Feasibility research & 23 planning docs (`docs/phase-0/`)
  - **Phase 1 / 1.1:** Monorepo (`apps/api`, `apps/web`, `packages/shared`), Express 5, React 19 + Vite + Tailwind, Prisma 7, native PostgreSQL 19.0 (`linkedin_mcp_dev`, `linkedin_mcp_test`), local MCP server (`get_system_info`, `get_service_status`), Dockerfiles, GitHub Actions CI (`docs/phase-1/`)
  - **Phase 2 / 2.1:** User auth (Argon2id, sessions, CSRF), AES-256-GCM credential vault, LinkedIn OAuth adapter + service, local OAuth 2.1 + MCP bearer auth (`get_account_info`, `check_permissions`), atomic TOCTOU/replay hardening, `.gitattributes`, 26 docs (`docs/phase-2/`)

---

## 3. Verified Baseline (`067ded7`)

- **PostgreSQL:** Native PostgreSQL `19.0` (`postgresql-x64-19`) running on `127.0.0.1:5432`; Prisma migrations (`20261215000000_init`, `20261215140500_phase2_auth_oauth`) up to date.
- **Automated Tests:** `58/58` passed (`14` test files) | **Coverage:** `96.80%` Stmts / `85.14%` Branches / `95.02%` Funcs / `97.18%` Lines
- **Security & CI:** `0` npm audit vulnerabilities | `main` GitHub Actions CI (`49584136813`) **PASS** (`Secret Scan` + `Quality, Build, Migrations & Tests`)

---

## 4. Exact Blocker & Next Action (Where We Left Off)

- **Gate C Result:** **PASS** (2026-12-16) — Live LinkedIn OAuth consent, disconnect, reconnect, and post-OAuth browser redirect to Account & Connections succeeded against `linkedin_mcp_dev`; `openid`, `profile`, `email`, and `w_member_social` granted; AES-256-GCM credentials stored (`ACTIVE`, `keyVersion: 1`, `hasRefreshToken: false`); `0` secrets in logs.
- **Next Phase:** **Phase 3 (LinkedIn Publishing Engine)** — waiting for explicit owner authorization to begin.

---

## 5. Key Commands & Paths

- **Full Check:** `npm run check` (`format:check`, `lint`, `typecheck`, `test`, `build`)
- **Coverage:** `npm run test:coverage`
- **Dev Servers:** `npm run dev` (API `:3000`, Web `:5173`)
- **DB Migrate:** `npx prisma migrate status` / `npx prisma migrate deploy`
- **Key Files:** `prisma/schema.prisma`, `apps/api/src/app.ts`, `apps/api/src/modules/linkedin/linkedin.service.ts`, `apps/api/src/modules/oauth21/oauth21.service.ts`, `apps/api/src/mcp/mcpServer.ts`, `apps/web/src/App.tsx`, `docs/assets/logo.png`
