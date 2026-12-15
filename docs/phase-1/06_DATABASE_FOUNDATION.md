# 06 — Database Foundation

## Setup (Prisma 7 + `@prisma/adapter-pg`)

- Configuration lives in [prisma.config.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma.config.ts).
- Runtime pooling is managed in [database.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/infrastructure/database.ts) using `pg.Pool` (`max: 10`, `connectionTimeoutMillis: 2000`) wrapped in `PrismaPg`.
- `checkReadiness(timeoutMs)` enforces a bounded `SELECT 1` check and returns `"up"`, `"down"`, or `"not_configured"` without leaking connection strings.

## Phase 1 Schema & Migration

- Schema: [prisma/schema.prisma](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma/schema.prisma) defines only `SystemMetadata` (`system_metadata` table) to verify migrations without introducing premature domain tables or fake credentials.
- Initial Migration: [migration.sql](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma/migrations/20261215000000_init/migration.sql).
- **Verification Status:** `prisma generate` succeeded (`v7.10.1`). Live `prisma migrate deploy` and `SELECT 1` against a running PostgreSQL instance are **NOT RUN** locally because PostgreSQL/Docker are not installed on this Windows host; CI runs both against `postgres:16-alpine`.
