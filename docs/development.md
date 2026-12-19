# Local Development Guide

## Prerequisites

- **Node.js** `>= 22.0.0` and **npm** `>= 10.0.0`
- **PostgreSQL** `16+` (native local service or Docker via `docker-compose.yml`)

## Setup

```bash
git clone https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git
cd LINKEDIN-MCP-BY-VISWA
npm ci
npm run setup
```

`npm run setup` creates `.env` from `.env.example` with fresh local cryptographic keys (`SESSION_SECRET`, `JWT_SIGNING_SECRET`, `CREDENTIAL_ENCRYPTION_KEY`).

1. Configure `DATABASE_URL` and `TEST_DATABASE_URL` in `.env` (or run `scripts/setup-local-db.ps1` on Windows to provision `linkedin_mcp_dev`, `linkedin_mcp_test`, `linkedin_mcp_migrator`, and `linkedin_mcp_app`).
2. Generate Prisma client, apply migrations, and verify environment:
   ```bash
   npx prisma generate
   npx prisma migrate deploy
   npm run doctor
   ```
3. Start backend (`:3000`) and frontend (`:5173`):
   ```bash
   npm run dev
   ```

## Common Commands

| Command                                  | Purpose                                                                                                         |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run check`                          | Prettier check, ESLint, workspace typecheck, unit/integration tests, and production build                       |
| `npm run test`                           | Run Vitest unit and integration suites                                                                          |
| `npm run test:coverage`                  | Run Vitest with V8 coverage thresholds (`>= 90%` statements, `>= 85%` branches)                                 |
| `npm run test:e2e`                       | Run Playwright browser end-to-end suite (`e2e/`)                                                                |
| `npm run format`                         | Format codebase with Prettier                                                                                   |
| `npm run build`                          | Build `shared`, `api`, and `web` workspaces                                                                     |
| `node scripts/verify-deployed.mjs <url>` | Verify live `/health/ready`, `/api/v1/system/info`, OAuth discovery, and unauthenticated `/mcp` `401` challenge |

## Permanent Asset Rule

Do **not** modify, rename, wrap, or remove `apps/web/public/google2548e70c21f4478b.html`. It must be served verbatim at `/google2548e70c21f4478b.html` with HTTP `200`.
