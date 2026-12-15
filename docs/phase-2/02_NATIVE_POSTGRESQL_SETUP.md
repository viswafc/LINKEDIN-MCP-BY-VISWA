# 02 — Native PostgreSQL Setup

- **Databases:** `linkedin_mcp_dev` (local development) and `linkedin_mcp_test` (isolated test database).
- **Least-Privilege Roles:**
  - `linkedin_mcp_migrator` (non-superuser): owns databases and holds `USAGE, CREATE` on `public` schema. Used exclusively via `MIGRATE_DATABASE_URL` / `TEST_MIGRATE_DATABASE_URL` in [prisma.config.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma.config.ts).
  - `linkedin_mcp_app` (non-superuser): holds `CONNECT`, `USAGE`, and `SELECT, INSERT, UPDATE, DELETE` on tables/sequences only. Used at runtime via `DATABASE_URL` / `TEST_DATABASE_URL`.
- **Setup Automation:** [scripts/setup-local-db.ps1](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/scripts/setup-local-db.ps1) revokes `PUBLIC` access on databases and `public` schema and writes gitignored `.env` without printing secrets.
