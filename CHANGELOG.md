# Changelog

All notable changes to **LINKEDIN MCP BY VISWA** are documented in this file.

## [1.0.0] — Official Public Launch & Production Release (`2026-12-19`)

- **Google Sign-In (OIDC) & Explicit Account Linking:** Added `GET /api/v1/auth/google/start`, `/api/v1/auth/google/callback`, and `DELETE /api/v1/auth/google/link` (`20261219120000_google_signin`) with `openid email profile` scopes, PKCE `S256`, JWKS `id_token` validation, anti-takeover auto-link protection, and `"Continue with Google"` UI.
- **Public SaaS Product Website & Stitch Design:** Implemented exact Google Stitch Editorial Crimson & Charcoal UI (`logo.png`, 3D hero/security visuals, scroll-spy active navigation indicator, dark mode), clean path routing (`/`, `/account`, `/integrations`, `/publishing`, `/calendar`, `/privacy`, `/terms`), Privacy Policy, Terms of Use, SEO metadata, Open Graph tags, `robots.txt`, and `sitemap.xml`.
- **Native Chat Multi-Image & PDF-to-Image Publishing (Up to 20 Images):** Added `PostDraftVersionMedia` and `PublicationMediaSnapshot` (migration `20261219000000_multi_image_publishing`), official LinkedIn `content.multiImage.images` payload (2–20 images with optional `altText`), `pdfjs-dist` + `@napi-rs/canvas` PDF-to-PNG conversion (`pdfConverter.ts`), bounded-concurrency `ingestFromChatBatch` with partial-failure rollback, `_meta["openai/fileParams"]: ["imageFile", "imageFiles"]`, `attach_media_to_draft` (`replace`/`append`/`remove`/`reorder`), and dashboard multi-image drag-and-drop/reordering UI.
- **Native Chat Image Integration & WebP Conversion:** Added OpenAI `_meta["openai/fileParams"]` (`imageFile`) on `ingest_media_from_chat` and `create_and_publish_post`, safe HTTPS redirect resolution, magic-byte validation, and `sharp` WebP-to-PNG conversion.
- **Direct Publishing Authorization Modes:** Added persistent, revocable account-level `PublishingAuthorizationMode` (`REVIEW` default, `DIRECT`, `DRAFT_ONLY`), `PATCH /api/v1/linkedin/accounts/:accountId/publishing-policy`, Account UI selector, `get_publishing_policy`, `disable_direct_publishing`, and unified `create_and_publish_post` (`28` total MCP tools).
- **LinkedIn Little Text Commentary Integrity:** Added `formatLinkedInCommentary` escaping all 15 Little Text reserved delimiters (`\ | { } @ [ ] ( ) < > # * _ ~`) so long multiline captions with URLs, parentheses, underscores, and hashtags are never silently truncated by `/rest/posts`, plus explicit `submittedText`, `submittedCharacterCount`, `contentHash`, and `contentVerification` receipts.
- **Cloud Production Deployment:** Deployed live on Render Free (`https://linkedin-mcp-by-viswa-api.onrender.com`) + Neon PostgreSQL (`7` migrations) + Backblaze B2 private media storage + Resend HTTPS API email delivery.

## [1.0.0-rc.1] — Cloud Product Delivery (`feat/cloud-product-delivery`)

- Implemented official LinkedIn Image API (`POST /rest/images?action=initializeUpload`, binary `PUT`, and `POST /rest/posts` `content.media.id` attachment).
- Added zero-dependency SigV4 S3/R2-compatible persistent object storage (`objectStorage.ts`) and per-user free-tier media quotas.
- Added chat-native MCP tools (`get_linkedin_connect_url`, `disconnect_linkedin_account`, `ingest_media_from_chat`, `attach_media_to_draft`) bringing the MCP suite to `25` tools.
- Added `render.yaml` Blueprint, `INSTALL.md` universal onboarding guide, `RELEASE_READINESS.md`, asymmetric `RS256`/`ES256` JWKS + `pg_advisory_xact_lock`, CIMD, and CI container runtime E2E.

## [0.8.0] — Phase 8 (Public Distribution Preparation, Stacked on PR #7)

- Added cross-platform `npm run setup` (`scripts/setup-local.mjs`) and `npm run doctor` (`scripts/doctor.mjs`) CLI diagnostics.
- Added open-source templates (`.github/ISSUE_TEMPLATE/`, `.github/pull_request_template.md`), `CHANGELOG.md`, `PROJECT_STATUS.md`, Privacy Policy Draft, Installation/Troubleshooting Guide (Windows/macOS/Linux), and full 21-tool MCP/API Reference.

## [0.7.0] — Phase 7 (Production Readiness, PR #7)

- Hardened multi-stage non-root [Dockerfile](Dockerfile) (`--omit=dev`, `HEALTHCHECK`, unprivileged Nginx web stage).
- Added [docker-compose.prod.yml](docker-compose.prod.yml) and TLS 1.2/1.3 reverse proxy [deploy/nginx.conf](deploy/nginx.conf).
- Added privacy-safe `GET /api/v1/system/metrics`, webhook email delivery adapter (`EMAIL_DELIVERY_MODE=webhook`), `DELETE /api/v1/auth/account` deletion flow, credential key-rotation tests, and 18-domain Phase 7 Security & Operations documentation.

## [0.6.0] — Phase 6 (Advanced Content Management & Product Frontend, PR #6)

- Added persistent `scheduled_publications` & `media_assets` Prisma models, atomic worker claiming with execution leases, `reconcileStaleSchedules()`, durable scheduling approval binding (`intendedScheduledForUtc` + `intendedTimezone`), auto-cancellation on draft edits/archives or LinkedIn disconnect, and `cleanupAbandonedMedia()`.
- Built full responsive Light/Dark product frontend (`IntegrationsPage`, `CalendarAndMediaPage`, enhanced `AccountPage` & `LandingPage`) backed by real REST endpoints.

## [0.5.0] — Phase 5 (AI Platform Interoperability, PR #5)

- Added `GET /api/v1/system/integrations`, `GET /api/v1/system/integrations/config`, and OpenAPI 3.1 REST fallback (`/api/v1/openapi.json`) with client config examples for Cursor, VS Code, Gemini CLI, Claude, and ChatGPT.

## [0.4.0] — Phase 4 (Universal Authenticated MCP Server, PR #4)

- Expanded Streamable HTTP MCP server (`16` -> `21` tools + `linkedin://capabilities` resource), hardened OAuth 2.1 PKCE S256 scope allowlists, consent flows, and non-bypassable human approval gates.

## [0.3.0] — Phase 3 (Publishing Engine, PR #3)

- Implemented immutable draft versioning, exact previews, single-use SHA-256 human approvals, idempotent LinkedIn publishing orchestrator, crash recovery (`OUTCOME_UNKNOWN` safe handling), and React publishing workspace (`LINKEDIN_LIVE_PUBLISH_ENABLED=false` pending Milestone 3.12 approval).

## [0.1.0–0.2.0] — Phases 0–2 (`main`)

- Completed official API feasibility research, TypeScript npm workspace monorepo, Argon2id user authentication, AES-256-GCM credential vault, MIT license, and verified live Gate C LinkedIn OAuth consent (`openid`, `profile`, `email`, `w_member_social`).
