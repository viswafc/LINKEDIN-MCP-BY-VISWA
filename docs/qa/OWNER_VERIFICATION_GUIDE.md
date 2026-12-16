# Owner-Assisted Live Verification Guide — LINKEDIN MCP BY VISWA

**Branch:** `feat/phase-8-public-distribution` (`a82ebbd`)  
**Safety State:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (live publishing disabled), public MCP disabled (`MCP_ALLOWED_HOSTS=127.0.0.1:3000,localhost:3000`).  
**Database:** Local PostgreSQL `linkedin_mcp_dev` (`127.0.0.1:5432`, 5/5 migrations applied).

---

## 1. Local Application URLs

- **Frontend Web App (Vite):** `http://127.0.0.1:5173`
- **Backend API (Express):** `http://127.0.0.1:3000`
- **Liveness / Readiness:** `http://127.0.0.1:3000/health/live` | `http://127.0.0.1:3000/health/ready`
- **System Info & OpenAPI 3.1:** `http://127.0.0.1:3000/api/v1/system/info` | `http://127.0.0.1:3000/api/v1/openapi.json`
- **Local MCP Endpoint (Streamable HTTP):** `http://127.0.0.1:3000/mcp`

---

## 2. Owner Exploratory Testing Steps (Safe Mode — No Real Publishing)

1. **Open the App:** Navigate to `http://127.0.0.1:5173` in Chrome.
2. **Sign In:** Go to **Account / Auth** (`http://127.0.0.1:5173/auth`) and sign in with your existing local account.
3. **Verify LinkedIn Connection:** On `/account`, confirm your LinkedIn connection status (`CONNECTED` or reconnect via **Connect LinkedIn** if the token expired) and inspect granted scopes (`openid`, `profile`, `email`, `w_member_social`).
4. **Verify Drafts, Preview & Approval Gate:** Open **Publishing** (`http://127.0.0.1:5173/publishing`), create a draft, inspect the exact preview, and test requesting/granting SHA-256 human approval. Note: clicking **Publish Now** while `LINKEDIN_LIVE_PUBLISH_ENABLED=false` is intentionally blocked by the live-publish safety gate.
5. **Verify Calendar & Media:** Open **Calendar & Media** (`http://127.0.0.1:5173/calendar`) to inspect Week/Month views, local-timezone scheduling inputs, and media attachment controls.
6. **Verify AI Integrations:** Open **Integrations** (`http://127.0.0.1:5173/integrations`) to inspect the platform compatibility catalog and MCP client configuration generator (Cursor, VS Code, Gemini CLI, Claude, ChatGPT).

---

## 3. Milestone 3.12 — Live Text Publication Workflow (Prepared, NOT Executed)

> **Do not run until you explicitly decide to publish 1 real verification post.**

1. **Pre-Flight Check:** Confirm your connected LinkedIn account on `http://127.0.0.1:5173/account` has an active, non-expired token with `w_member_social`.
2. **Temporary Enablement:** Set `LINKEDIN_LIVE_PUBLISH_ENABLED=true` in local `.env` and restart `npm run dev` (do **not** commit `.env`).
3. **Draft & Preview:** In `http://127.0.0.1:5173/publishing`, create a draft with the approved text:
   - _Text:_ `Testing LINKEDIN MCP BY VISWA Phase 3 publishing integration (human-approved single-post verification).`
   - _Visibility:_ `CONNECTIONS` (recommended) or `PUBLIC`.
4. **Human Approval & Single Publish:** Review the exact preview, confirm the SHA-256 human approval modal, and click **Publish Now** once.
5. **Evidence & Immediate Lock-Down:** Verify the returned LinkedIn post URN/ID in **Publication History** and on your LinkedIn feed, then immediately set `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (or remove it from `.env`) and restart `npm run dev`.
6. **Cleanup Note:** `w_member_social` does not grant API post deletion in this phase; delete the test post manually via LinkedIn UI if desired.

---

## 4. Safe Sequential Integration Plan for Stacked PRs (#3–#8)

The 6 open PRs form a linear stack (`main ← #3 ← #4 ← #5 ← #6 ← #7 ← #8`) and all report `MERGEABLE`:

1. **Merge PR #3 (`feat/phase-3-linkedin-publishing-engine` → `main`):** Merge via GitHub (`Merge pull request` or `gh pr merge 3 --merge` — **avoid squash-merging stacked PRs** if you want subsequent PR diffs to stay clean without rebase conflicts). Wait for `main` CI if enabled, then update PR #4's base or verify PR #4's diff cleanly targets `main`.
2. **Merge PR #4 (`feat/phase-4-universal-mcp-server` → `main`):** Change base branch of PR #4 from `feat/phase-3-linkedin-publishing-engine` to `main` (GitHub auto-retargets or `gh pr edit 4 --base main`), confirm CI green, and merge.
3. **Merge PR #5 (`feat/phase-5-ai-platform-integration` → `main`):** Retarget base to `main`, confirm CI green, and merge.
4. **Merge PR #6 (`feat/phase-6-advanced-content-management` → `main`):** Retarget base to `main`, confirm CI green, and merge.
5. **Merge PR #7 (`feat/phase-7-production-readiness` → `main`):** Retarget base to `main`, confirm CI green, and merge.
6. **Merge PR #8 (`feat/phase-8-public-distribution` → `main`):** Retarget base to `main`, confirm both `Quality, Build, Migrations & Tests` (including Playwright E2E) and `Secret Scan` pass, and merge.
7. **Post-Merge Sync:** Locally run `git checkout main && git pull origin main && npm ci && npx prisma migrate deploy && npm run check`.

> **Tip:** Alternatively, if you prefer a single fast-forward/merge without retargeting 5 intermediate PRs, merging `#3 → #4 → #5 → #6 → #7 → #8` sequentially from bottom up with merge commits preserves exact commit hashes so each next PR's diff stays clean.

---

## 5. Unresolved Production OAuth Security Findings & Public MCP Boundary

- **Public MCP Disabled (`MCP_ALLOWED_HOSTS=127.0.0.1:3000,localhost:3000`):** `/mcp` is strictly bound to local loopback hosts (`127.0.0.1` / `localhost`).
- **Custom OAuth 2.1 Authorization Server (ADR-004, `docs/phase-4/01_OAUTH_AUTHORIZATION_EVALUATION.md`):**
  - Strengthened for local/self-hosted operation (strict scope allowlisting, JWT-to-DB-grant scope intersection, rate limiting on DCR/token endpoints, atomic PKCE `S256` + refresh token rotation, explicit consent verification).
  - **Unresolved for Public Multi-Tenant Exposure:** Before exposing `/mcp` or `/oauth/*` on a public HTTPS domain, migrate the authorization server from the custom HS256/local implementation to a maintained OIDC/OAuth 2.1 provider (e.g., `oidc-provider` with PostgreSQL adapter or an external SaaS IdP) supporting asymmetric `RS256`/`ES256` signing and `JWKS` key rotation.
- **Production Email Delivery:** Email verification and password reset currently rely on SMTP/webhook configuration; configure a verified production email/webhook provider before public launch.
