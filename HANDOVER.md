# HANDOVER — LINKEDIN MCP BY VISWA

**Last Updated:** 2026-12-19T09:02:00+05:30  
**Current Milestone:** Production Verified — Native Image (`openai/fileParams`) & Direct Publishing Live  
**Current Objective:** Owner refreshes/reconnects the ChatGPT connector so ChatGPT drops its cached 25-tool schema and discovers the live 28-tool schema (`create_and_publish_post` + `imageFile`), then runs 1 real image post  
**Current Branch / Base Branch:** `main` (PRs `#3`–`#13` merged)  
**Latest Local / Remote Commit:** `c54fa6d` (`feat(mcp,media,publishing): add openai/fileParams, WebP->PNG conversion, direct publishing modes, and create_and_publish_post`)  
**Working Tree Status:** Updating `HANDOVER.md` and `RELEASE_READINESS.md`

---

## Implementation State

- **Completed & Deployed Live on Render (`https://linkedin-mcp-by-viswa-api.onrender.com`):**
  - Render Free web service `linkedin-mcp-by-viswa-api` (`srv-dchceh2vcj2c73albglg`) running `c54fa6d`, serving both the React web UI and `/api/v1/*` + `/mcp`.
  - Neon Free PostgreSQL (`morning-dust-76631887`, `production` branch `br-little-frost-biwiho1b`, DB `linkedin_mcp`, PG `18.7`): all **7** Prisma migrations applied (`20261218000000_publishing_authorization_modes` latest) + `linkedin_mcp_app` least-privilege grants verified.
  - Backblaze B2 private bucket `linkedin-mcp-by-viswa-media` (`eu-central-003`, SSE-B2, Object Lock disabled, `$0.00` free caps).
  - Resend HTTPS API email delivery (`https://api.resend.com/emails` using `SMTP_PASS` key; bypasses Render Free SMTP port block).
  - LinkedIn Developer App (`265243113`) callback `https://linkedin-mcp-by-viswa-api.onrender.com/api/v1/linkedin/oauth/callback` registered.
  - Native ChatGPT image support (`_meta: { "openai/fileParams": ["imageFile"] }` on both `ingest_media_from_chat` and `create_and_publish_post`), safe HTTPS redirects, magic-byte validation, and `sharp` WebP -> PNG conversion.
  - Configurable publishing authorization modes (`REVIEW` default, `DIRECT`, `DRAFT_ONLY`), `PATCH /api/v1/linkedin/accounts/:accountId/publishing-policy`, Account UI selector, `get_publishing_policy`, `disable_direct_publishing`, and unified `create_and_publish_post`.
- **Root Cause Identified (2026-12-19):**
  - Raw production `tools/list` on `https://linkedin-mcp-by-viswa-api.onrender.com/mcp` verified **`28` tools** with `imageFile` and `_meta: { "openai/fileParams": ["imageFile"] }` intact on both `ingest_media_from_chat` and `create_and_publish_post`.
  - ChatGPT showing the old `base64Data`/`sourceUrl`-only schema is caused by **ChatGPT's cached connector schema**, not the deployed server.
- **Pending Owner Verification:**
  - Refresh (or remove and re-add) the `LINKEDIN MCP BY VISWA` connector in ChatGPT Settings -> Apps & Connectors.
  - On `https://linkedin-mcp-by-viswa-api.onrender.com/account`, confirm LinkedIn is `CONNECTED` and set **AI Publishing Mode** to **Direct Publishing Mode** if one-step chat publishing is desired.
  - Execute 1 real image post in ChatGPT and confirm the actual LinkedIn post URN/URL before tagging `v1.0.0`.

---

## Verification & Runtime State

- **Last Consolidated Check (`npm run check`):** PASS — `format:check`, `lint` (`0` errors), `typecheck` (`shared`, `api`, `web`), `vitest run` (**26/26 files, 104/104 tests**), and `npm run build`.
- **Last Live Production Verification (`2026-12-19`, `task-4030`):**
  - `tools/list` returned **28 tools** on `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`.
  - Verified live `ingest_media_from_chat` and `create_and_publish_post` include `imageFile` (`file_id`, `download_url`, `name?`, `mime_type?`) and `_meta: { "openai/fileParams": ["imageFile"] }`.
  - Verified live `get_publishing_policy`, `disable_direct_publishing`, and `create_and_publish_post` are present; disposable test account deleted cleanly.
- **Database Migration Status:** `7` migrations applied cleanly to `linkedin_mcp_dev`, `linkedin_mcp_test`, and Neon production `linkedin_mcp`.
- **Current Safety Configuration:** `LINKEDIN_LIVE_PUBLISH_ENABLED=true` (enabled per explicit owner authorization on 2026-12-17); `DIRECT` mode requires explicit owner opt-in in `/account` and cannot be enabled by AI clients.
- **Open Pull Requests:** None (PRs `#3`–`#13` merged into `main`).
- **Recovery Instructions:** Read `HANDOVER.md` and `bible.md`, run `git status --short && npm run doctor`, and never expose secrets or reset uncommitted changes.
