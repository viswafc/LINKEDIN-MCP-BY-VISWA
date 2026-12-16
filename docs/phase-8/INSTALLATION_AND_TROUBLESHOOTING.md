# Installation & Troubleshooting Guide (Windows, Linux, macOS)

## Prerequisites

- **Node.js** `>= 22.0.0` and **npm** `>= 10.0.0`
- **PostgreSQL** `16+` running locally (or Docker Compose via `docker-compose.yml`)

## Quick Start (All Supported Platforms)

```bash
git clone https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git
cd LINKEDIN-MCP-BY-VISWA
npm ci
npm run setup
```

1. Edit `.env` (created by `npm run setup` with fresh local `SESSION_SECRET`, `JWT_SIGNING_SECRET`, and `CREDENTIAL_ENCRYPTION_KEY`) and verify `DATABASE_URL` points to your PostgreSQL database (`linkedin_mcp_dev`).
2. Apply migrations & run diagnostics:

```bash
npm run db:migrate:deploy
npm run doctor
npm run dev
```

- **Web Control Plane:** `http://127.0.0.1:5173`
- **Backend REST API & Streamable HTTP MCP:** `http://127.0.0.1:3000` (`/mcp`)

## Platform Notes

- **Windows:** Native PostgreSQL service installers put `psql` / `pg_isready` in `C:\Program Files\PostgreSQL\<ver>\bin`. Add that directory to `PATH` if `npm run doctor` reports `pg_isready not on PATH`.
- **macOS (Homebrew):** `brew install postgresql@16 node@22 && brew services start postgresql@16`.
- **Linux (Debian/Ubuntu):** Install PostgreSQL 16+ and Node 22 LTS via official OS/NodeSource repositories; ensure local port `5432` binds `127.0.0.1`.

## Common Troubleshooting

- **`DATABASE_UNAVAILABLE` / HTTP 503 on `/health/ready`:** Check `npm run doctor`, ensure PostgreSQL is running on `127.0.0.1:5432`, and run `npm run db:migrate:deploy`.
- **`Missing CSRF token` / HTTP 403 on mutations:** Web mutations require both the `HttpOnly` session cookie (`credentials: "include"`) and matching `x-csrf-token` header from `/api/v1/auth/me?refreshCsrf=1` or login response.
- **Schedule rejected with HTTP 409:** Ensure `PublicationApproval` was issued with explicit `intendedScheduledForUtc` and `intendedTimezone` matching the scheduled time, and was not invalidated by a subsequent draft edit.
