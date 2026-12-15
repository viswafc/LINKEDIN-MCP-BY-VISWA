# 11 — Docker & Local Infrastructure

## Configuration Summary

- [Dockerfile](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/Dockerfile): Multi-stage `node:22-alpine` build producing non-root `api` (`appuser`) and `web` (`nginxinc/nginx-unprivileged`) targets with zero embedded secrets.
- [docker-compose.yml](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docker-compose.yml): Defines `postgres:16-alpine` (persistent `pgdata` volume, `pg_isready` healthcheck), `api`, and `web`.
- **Network Safety:** All host port bindings use `127.0.0.1:` (`5432`, `3000`, `5173`) so neither PostgreSQL nor the unauthenticated Phase 1 MCP endpoint is exposed on external network interfaces.
- **Validation Status:** Docker is not installed on the local development host, so `docker compose build` / `up` was **NOT RUN** and requires verification once Docker Desktop is installed.
