# 12 — CI/CD Configuration

## GitHub Actions Workflow

Defined in [.github/workflows/ci.yml](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/.github/workflows/ci.yml):

- **Permissions:** Least privilege (`contents: read`).
- **Triggers:** `push` (`main`, `feat/**`) and `pull_request` (`main`).
- **Services:** `postgres:16-alpine` with health check for live migration and test validation.
- **Pipeline Steps:** `npm ci` -> `format:check` -> `lint` -> `db:generate` -> `typecheck` -> `prisma migrate deploy` -> `test` -> `build` -> `npm audit --audit-level=high` -> Gitleaks secret scan.
- **Status:** Authored locally; **remote CI has NOT RUN** because changes have not been pushed.
