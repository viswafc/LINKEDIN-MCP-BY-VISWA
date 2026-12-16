# Production Deployment & Infrastructure Plan — LINKEDIN MCP BY VISWA

**Updated:** 2026-12-16  
**Target Release:** Self-Hosted / Cloud HTTPS Production Readiness  
**Safety Default:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false` (must only be enabled intentionally by the operator).

---

## 1. OAuth 2.1 Public Exposure Assessment

- **Verified Capabilities:** Asymmetric `RS256`/`ES256` JWT signing, AES-256-GCM encrypted `OAuthSigningKey` PostgreSQL storage, `GET /.well-known/jwks.json`, zero-downtime key rotation (`rotateSigningKey()`), RFC 8414 AS metadata, RFC 9728 protected-resource metadata, PKCE `S256`, RFC 8707 `resource` binding, RFC 7591 Dynamic Client Registration (DCR), RFC 7009 `/oauth/revoke`, and HTML browser consent (`GET/POST /oauth/authorize`).
- **Remaining Protocol Gap:** **Client ID Metadata Documents (CIMD)** (fetching HTTPS URL `client_id` metadata documents per the newer MCP revision) is not yet implemented; clients must use RFC 7591 DCR (`/oauth/register`).
- **Verdict:** Suitable for self-hosted/controlled HTTPS deployment with DCR-capable MCP clients once deployed behind TLS (`https://`) with `MCP_REQUIRE_AUTH=true` and `MCP_ALLOWED_HOSTS` pinned to your production domain. Keep `MCP_ALLOWED_HOSTS` restricted to loopback locally until deployed.

---

## 2. Container Runtime Status (Local Machine)

- **Detected Locally:** `NO_DOCKER` (Docker Engine / Docker Desktop not installed on this Windows host).
- **Owner Verification Procedure (Once Docker Desktop is Approved & Installed):**
  1. Install Docker Desktop on Windows (WSL2 backend) with owner approval.
  2. Copy `.env.production.example` to `.env.production` and populate secrets (`node scripts/generate-keys.mjs`).
  3. Build & start: `docker compose -f docker-compose.yml -f docker-compose.prod.yml --env-file .env.production up -d --build`.
  4. Verify non-root execution, `/health/live`, `/health/ready`, migrations (`npx prisma migrate deploy`), and graceful shutdown (`docker compose down`).

---

## 3. Hosting Feasibility & Cost Comparison

| Provider                         | Type                 | Est. Monthly Cost                           | Persistent PostgreSQL                         | Background Worker               | HTTPS / Custom Domain         | Trade-offs                                                      |
| -------------------------------- | -------------------- | ------------------------------------------- | --------------------------------------------- | ------------------------------- | ----------------------------- | --------------------------------------------------------------- |
| **Hetzner Cloud (CX22 / CAX11)** | VPS + Docker Compose | **~€4–€6/mo**                               | Self-hosted in Docker volume                  | Always-on (same container/host) | Caddy/Nginx + Let's Encrypt   | Lowest cost, no sleep/cold starts; manual OS/backup maintenance |
| **Fly.io**                       | Micro-VM PaaS        | **~$6–$10/mo** (`$5` free credit w/ card)   | Managed Postgres from `~$4/mo`                | Always-on Machine               | Built-in TLS + custom domains | Minimal ops; usage-billed                                       |
| **Railway**                      | Container PaaS       | **~$10–$15/mo** (`$5` hobby plan)           | Managed Postgres (usage-billed)               | Always-on service               | Built-in TLS + custom domains | Fast setup; usage overages if traffic spikes                    |
| **Render**                       | Managed PaaS         | **$13+/mo** (`$7` web + `$6` PG)            | Managed PG (`$6+/mo`; free DB deletes in 30d) | Paid web/worker                 | Built-in TLS + custom domains | Free tier sleeps & deletes DB after 30 days                     |
| **DigitalOcean**                 | IaaS + Managed DB    | **$19–$36/mo** (`$4–$6` Droplet + `$15` PG) | Managed PG from `$15/mo`                      | Droplet/App Platform            | Built-in / Nginx              | Higher baseline cost for managed DB                             |

- **Recommended Minimum-Cost Architecture (~€4–€6/mo):** Single **Hetzner Cloud VPS** running `docker-compose.yml` + `docker-compose.prod.yml` behind Nginx/Caddy TLS (`deploy/nginx.conf`), local PostgreSQL volume with daily encrypted `pg_dump` backups to object storage.
- **Recommended Scalable Production Architecture (~$15–$30/mo):** **Fly.io** or **Railway** (horizontally scalable stateless API/Web containers + separate worker process) paired with Managed PostgreSQL (automated PITR backups), external SMTP (Postmark/SES/Resend), and S3/R2 object storage for media binaries.

---

## 4. Required Services & Owner Actions Before Go-Live

1. **Domain & TLS:** Point DNS `A`/`AAAA` record (e.g. `mcp.yourdomain.com`) to host; terminate TLS 1.2+ at Nginx/Caddy/Cloudflare.
2. **LinkedIn Developer Portal:** Add production callback `https://mcp.yourdomain.com/api/v1/linkedin/oauth/callback` to Authorized Redirect URLs.
3. **Production Email:** Configure SMTP (`EMAIL_DELIVERY_MODE=smtp`, `SMTP_HOST`, `EMAIL_FROM`, credentials) or Webhook (`EMAIL_DELIVERY_MODE=webhook`).
4. **Secrets:** Generate fresh `SESSION_SECRET`, `JWT_SIGNING_SECRET`, and `CREDENTIAL_ENCRYPTION_KEY` via `node scripts/generate-keys.mjs`.

---

## 5. Deployment Sequence

1. Run `npm run check && npm run build && node scripts/deploy-preflight.mjs`.
2. Apply migrations using the migrator role: `npx prisma migrate deploy`.
3. Start containers (`docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d`).
4. Verify `GET https://mcp.yourdomain.com/health/live`, `GET /health/ready`, `GET /.well-known/oauth-authorization-server`, and `GET /.well-known/jwks.json`.
5. Keep `LINKEDIN_LIVE_PUBLISH_ENABLED=false` until smoke tests pass; enable only when ready for live publishing.

---

## 6. Backup, Monitoring & Rollback Plan

- **Backups:** Daily `pg_dump -Fc` of `linkedin_mcp_prod` + `OAuthSigningKey` / `EncryptedCredential` tables, encrypted before off-host storage; test `pg_restore` monthly.
- **Monitoring:** Poll `/health/live` (30s) and `/health/ready` (DB check); scrape `/system/metrics` internally (never expose database credentials).
- **Rollback:**
  1. Immediately set `LINKEDIN_LIVE_PUBLISH_ENABLED=false` and `MCP_ENABLED=false` if an incident occurs.
  2. Roll back container image tag (`docker compose up -d --no-deps api web`) to the previous known-good digest.
  3. Restore PostgreSQL snapshot if schema rollback is required (`pg_restore`).

---

## 7. Real AI-Client Verification Plan (Post-HTTPS Deploy)

1. Connect **Claude** / **ChatGPT** custom MCP connector to `https://mcp.yourdomain.com/mcp`.
2. Confirm `401` + `WWW-Authenticate` triggers RFC 9728 / RFC 8414 discovery, DCR registration (`/oauth/register`), and browser consent (`GET/POST /oauth/authorize`).
3. Verify read-only MCP tool (`get_account_info`), draft creation (`create_draft`), and confirm `publish_approved_post` is blocked without SHA-256 human approval.
