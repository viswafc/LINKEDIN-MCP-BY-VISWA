# Deployment & Operations

## Production Architecture

The repository ships a multi-stage `Dockerfile` where the `api` stage builds `packages/shared`, `apps/api`, and `apps/web`, and serves the compiled React frontend (`apps/web/dist`) from Express alongside the REST API and `/mcp` endpoint.

### Hosted Free-Tier Stack (Current Live Reference)

- **Compute:** Render Web Service (`render.yaml`, Docker runtime)
- **Database:** Neon Serverless PostgreSQL (`MIGRATE_DATABASE_URL` direct for Prisma migrations; `DATABASE_URL` pooled for runtime)
- **Object Storage:** S3-compatible private bucket (e.g., Backblaze B2 or Cloudflare R2) via `OBJECT_STORAGE_*`
- **Email (Optional):** SMTP or Resend webhook adapter (`EMAIL_DELIVERY_MODE`)
- **Authentication:** Google Sign-In OIDC (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) + LinkedIn OAuth (`LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REDIRECT_URI`)

### Self-Hosted Docker / VPS Stack

1. Copy `.env.example` to `.env` (or `.env.production` for `docker-compose.prod.yml`) and generate strong secrets:
   ```bash
   node scripts/generate-keys.mjs
   ```
2. Run preflight validation before exposing publicly:
   ```bash
   node scripts/deploy-preflight.mjs
   ```
3. Apply database migrations with the migrator role:
   ```bash
   npx prisma migrate deploy
   ```
4. Start with Docker Compose + TLS reverse proxy (`deploy/nginx.conf`, ensuring `proxy_buffering off` on `/mcp` and `/.well-known/*`):
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
   ```

## Database Migrations in CI/CD

- `.github/workflows/migrate-production.yml` automatically applies pending Prisma migrations when changes to `prisma/schema.prisma` or `prisma/migrations/**` are pushed to `main`, using the repository's protected `MIGRATE_DATABASE_URL` secret.
- Always apply migrations before serving incompatible application code.

## Backup, Restore & Key Rotation

```bash
# Backup (using direct migrator URL)
pg_dump "$MIGRATE_DATABASE_URL" --format=custom --no-owner --no-acl --file="linkedin_mcp_$(date +%Y%m%d_%H%M%S).dump"

# Restore into clean target database
pg_restore --dbname="$TARGET_DATABASE_URL" --clean --if-exists --no-owner --no-acl linkedin_mcp_YYYYMMDD_HHMMSS.dump
npx prisma migrate deploy
```

- **Encryption Key Rotation:** Increment `CREDENTIAL_ENCRYPTION_KEY_VERSION`, decrypt existing `encrypted_credentials` rows with the previous key + AAD (`user:${userId}|account:${accountId}|v${N}`), re-encrypt with `v${N+1}`, and restart API instances with the new key.
- **Abandoned Media Cleanup:** `MediaService.cleanupAbandonedMedia()` runs alongside scheduler ticks to prune `INITIALIZED` uploads older than 24 hours.
