# Phase 8 — Distribution & Release Preparation Checklist

**Release Status:** **NOT RELEASED / NOT PUBLISHED** (Preparation only pending owner approvals and PR merges)

## 1. Self-Hosted Distribution Targets

- **Source Checkout + Native PostgreSQL (Verified Locally on Windows):** Supported via `npm run setup`, `npm run db:migrate:deploy`, `npm run doctor`, `npm run dev` / `npm start`.
- **Containerized Docker Compose Distribution:** Configured via [Dockerfile](../../Dockerfile), [docker-compose.yml](../../docker-compose.yml), and [docker-compose.prod.yml](../../docker-compose.prod.yml) behind [deploy/nginx.conf](../../deploy/nginx.conf). Container runtime verification remains **NOT RUN** in this local Windows environment (Docker Engine not installed).

## 2. MCP Registry & Client Directory Prerequisites

Before submitting to Anthropic Claude Connectors Directory, OpenAI ChatGPT Apps/Connectors, or public MCP registries:

1. Deploy over public HTTPS (`APP_BASE_URL` / `WEB_BASE_URL`) with valid CA-signed TLS certificates.
2. Publish hosted Privacy Policy (using [PRIVACY_POLICY_DRAFT.md](./PRIVACY_POLICY_DRAFT.md)) and Terms of Service URLs in your LinkedIn Developer Portal app and AI directory listing.
3. Enable `MCP_REQUIRE_AUTH=true` and `EMAIL_DELIVERY_MODE=webhook` (with verified transactional email endpoint).
4. Execute **Milestone 3.12** live single-post LinkedIn verification and audit `POST /rest/posts` behavior end-to-end.

## 3. Pre-Release Owner Checklist

- [ ] Merge stacked PRs (`#3 → #4 → #5 → #6 → #7 → #8 → main`).
- [ ] Complete Milestone 3.12 controlled live publish test (`LINKEDIN_LIVE_PUBLISH_ENABLED=true`).
- [ ] Build & runtime-verify Docker images in CI or a Docker-enabled host.
- [ ] Tag `v1.0.0` only after external HTTPS & directory review requirements pass.
