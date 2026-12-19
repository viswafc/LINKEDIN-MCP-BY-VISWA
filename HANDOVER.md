# HANDOVER — LINKEDIN MCP BY VISWA

**Last Updated:** 2026-12-19T13:59:00+05:30  
**Current Milestone:** v1.0.0 — Production Recovery & Final Release Acceptance (`main` @ `2baf407`)  
**Current Objective:** Await owner authorization for the controlled 10-image live acceptance post, Resend custom domain verification (`EMAIL_FROM`), and final `v1.0.0` Git tag / GitHub Release.  
**Current Branch / Base Branch:** `main`  
**Development Workflow:** Follow **Section 7 (Permanent Development Rule — Delivery First, Risk-Based Verification)** in `bible.md`.

---

## Verified Production State (`https://linkedin-mcp-by-viswa-api.onrender.com`)

- **Database Migration (`20261219000000_multi_image_publishing`):** Applied to Neon `linkedin_mcp` (`production` branch) via GitHub Actions workflow `.github/workflows/migrate-production.yml` (Run `50464372952`, `33s`, PASS) using protected repository secret `MIGRATE_DATABASE_URL`.
- **Live Browser & API Verification (2026-12-19):**
  - `/` (`v1.0.0`, `28` MCP tools, Stitch UI + hero image + dark mode): **PASS**
  - `/account` (LinkedIn `CONNECTED`, `Direct Publishing Mode`, `ChatGPT` OAuth 2.1 authorized): **PASS**
  - `/publishing` (`GET /api/v1/drafts?status=ACTIVE` -> `200`, `GET /api/v1/publications` -> `200`, 2 existing drafts & 3 `PUBLISHED` posts intact, test draft create/reload/archive verified, `0 / 20` multi-image/PDF UI rendered): **PASS**
  - `/privacy` & `/terms`: **HTTP 200**, zero console errors.
- **Migration Failure Recovery & Rollback Policy:**
  - `.github/workflows/migrate-production.yml` runs `prisma migrate status` -> `prisma migrate deploy` -> `prisma migrate status` automatically on `main` pushes touching `prisma/` or manually via `workflow_dispatch`.
  - If a migration fails, inspect `_prisma_migrations` in Neon (`production`), restore via Neon PITR or roll back Render to the prior schema-compatible commit, and reconcile with `prisma migrate resolve` only after verifying schema state.
- **Credential Hygiene:**
  - Tracked repository files scanned via `git grep` and Gitleaks CI (`Secret Scan` PASS). Never include passwords, session cookies, tokens, or connection strings in chat reports, handover files, or browser QA summaries.

---

## Pending Owner Actions Before `v1.0.0` Tag

1. **Optional Password Rotation:** Rotate the test user password if desired before public launch.
2. **Public Email Delivery:** Verify a custom domain + SPF/DKIM/DMARC DNS records in Resend and set `EMAIL_FROM` on Render (`onboarding@resend.dev` sandbox restricts delivery to the Resend account owner's email).
3. **10-Image Live Acceptance Post & `v1.0.0` Release:** Refresh the `LINKEDIN MCP BY VISWA` connector in ChatGPT (**Settings -> Apps & Connectors**) and authorize publishing the controlled 10-image acceptance post, then approve creating the `v1.0.0` Git tag and GitHub Release.
