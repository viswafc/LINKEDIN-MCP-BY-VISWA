# 05 — Backend Foundation

## Architecture

- `apps/api/src/app.ts` exports `createApp({ config, logger, db })` without binding a network port so Supertest and Vitest instantiate it cleanly.
- `apps/api/src/server.ts` loads `.env`, validates configuration via `parseEnv()`, initializes Pino and Prisma, starts `app.listen()`, and handles `SIGINT`/`SIGTERM` graceful shutdown (closing HTTP server, MCP runtime, and PG pool).

## Implemented Endpoints

| Method & Path             | Purpose                                                                       | Status Codes                          |
| ------------------------- | ----------------------------------------------------------------------------- | ------------------------------------- |
| `GET /health/live`        | Process liveness check (no DB dependency)                                     | `200`                                 |
| `GET /health/ready`       | Bounded 2s PostgreSQL `SELECT 1` readiness check                              | `200` (`ready`) / `503` (`not_ready`) |
| `GET /api/v1/system/info` | Non-sensitive app metadata, Phase 1 status, LinkedIn unavailable flag         | `200`                                 |
| `ALL /mcp`                | Local-only Streamable HTTP MCP endpoint (`MCP_ENABLED=true` in dev/test only) | `200`/`403`/`406`                     |

## Structured Logging & Redaction

Pino logs `correlationId`, `method`, `path`, `statusCode`, and `durationMs` without logging request bodies. `authorization`, `cookie`, `x-api-key`, `set-cookie`, `accessToken`, `refreshToken`, `clientSecret`, `password`, and `databaseUrl` fields are redacted to `[REDACTED]`.
