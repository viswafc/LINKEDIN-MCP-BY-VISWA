# HANDOVER — LINKEDIN MCP BY VISWA

**Last Updated:** 2026-12-19T13:55:00+05:30  
**Current Milestone:** v1.0.0 — Production Recovery & Final Release Acceptance (`main` @ `f90be52`)  
**Current Objective:** Apply `20261219000000_multi_image_publishing` to Neon production via `.github/workflows/migrate-production.yml`, verify `/api/v1/drafts`, `/api/v1/publications`, and `/publishing` return `200`, and complete final release acceptance checks.  
**Current Branch / Base Branch:** `main`  
**Development Workflow:** Follow **Section 7 (Permanent Development Rule — Delivery First, Risk-Based Verification)** in `bible.md` (targeted risk-based verification; no redundant full-suite/coverage runs).

---

## Implementation & Deployment State

- **Live Production (`https://linkedin-mcp-by-viswa-api.onrender.com`):**
  - Deployed `v1.0.0` (`28` MCP tools, Stitch Editorial Crimson & Charcoal UI, multi-image `<= 20` + PDF-to-PNG conversion).
  - Homepage (`/`) and Account (`/account`) verified live in Chrome; `/account` shows LinkedIn `CONNECTED`, `Direct Publishing Mode`, and `ChatGPT` authorized.
  - **Active Production Blocker:** `GET /api/v1/drafts` and `GET /api/v1/publications` return `500` until `20261219000000_multi_image_publishing` is applied to Neon `linkedin_mcp` (`production` branch).
- **Schema Migration Automation (`.github/workflows/migrate-production.yml`):**
  - Runs `npx prisma migrate status` -> `npx prisma migrate deploy` -> `npx prisma migrate status` using protected GitHub Actions secret `MIGRATE_DATABASE_URL` on `workflow_dispatch` or `main` pushes touching `prisma/`.
  - **Failure Recovery & Rollback:** If a migration fails mid-way, inspect `_prisma_migrations` in Neon (`production`), restore from Neon point-in-time recovery (PITR) or roll back Render to the prior schema-compatible commit before serving traffic, and resolve failed migration state with `npx prisma migrate resolve` only after verifying schema state.
- **Credential Hygiene:**
  - Tracked repository files scanned via `git grep` and Gitleaks CI (`Secret Scan` PASS). Never include passwords, session cookies, tokens, or connection strings in chat reports, handover files, or browser QA summaries.
  - Owner action recommended after acceptance: rotate the test account password if shared during QA and verify a custom domain in Resend (`EMAIL_FROM`) to lift the `onboarding@resend.dev` sandbox restriction.

---

## Pending Owner Actions Before `v1.0.0` Tag

1. Refresh the `LINKEDIN MCP BY VISWA` connector in ChatGPT (**Settings -> Apps & Connectors**) and execute the **10-image live acceptance post** when ready.
2. Verify a custom domain + SPF/DKIM/DMARC records in Resend and update `EMAIL_FROM` on Render (for public user email delivery).
3. Approve creating the `v1.0.0` Git tag and GitHub Release.
