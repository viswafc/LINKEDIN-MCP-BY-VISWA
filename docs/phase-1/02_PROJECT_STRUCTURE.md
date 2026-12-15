# 02 — Project Structure

```text
LINKEDIN-MCP-BY-VISWA/
  apps/
    api/
      src/
        config/env.ts                  # Zod runtime environment validation
        core/errors.ts                 # Typed AppError class
        infrastructure/
          database.ts                  # Prisma 7 + pg Pool lifecycle & readiness check
          logger.ts                    # Pino structured logger with secret redaction
        mcp/mcpServer.ts               # Local Streamable HTTP MCP server & read-only tools
        middleware/
          correlationId.ts             # X-Request-Id tracking
          errorHandler.ts              # 404 & centralized error formatter
          requestLogger.ts             # Request timing & metadata logging
        modules/
          health/health.routes.ts      # GET /health/live, GET /health/ready
          system/system.routes.ts      # GET /api/v1/system/info
        app.ts                         # Express application factory (testable without port bind)
        server.ts                      # HTTP server startup & graceful shutdown
      tests/
        unit/                          # env & database/logger unit tests
        integration/                   # Supertest REST/security & MCP client protocol tests
    web/
      src/
        components/StatusBadge.tsx     # Reusable status pill
        layouts/AppLayout.tsx          # Accessible header, nav & attribution footer
        pages/LandingPage.tsx          # Minimal Phase 1 landing & connectivity status page
        services/systemApi.ts          # Zod-validated API client
        styles/index.css               # Tailwind CSS v4 entry
        App.tsx / main.tsx
      tests/                           # Vitest + React Testing Library tests
  packages/
    shared/
      src/
        constants/index.ts             # App metadata, capabilities & planned roadmap
        contracts/index.ts             # Inferred TypeScript contract types
        errors/index.ts                # Shared ErrorCode & ApiErrorSchema
        schemas/index.ts               # Shared Zod response/output schemas
        index.ts
  prisma/
    schema.prisma                      # Minimal Phase 1 SystemMetadata entity
    migrations/20261215000000_init/    # Initial PostgreSQL DDL migration
  docs/
    phase-0/                           # Phase 0 research & architecture (24 docs)
    phase-1/                           # Phase 1 implementation docs (15 docs)
  .github/workflows/ci.yml             # CI quality, migration, test, build & Gitleaks
  Dockerfile                           # Multi-stage non-root targets (api, web)
  docker-compose.yml                   # Local Postgres 16 + API + Web stack
  prisma.config.ts                     # Prisma 7 configuration
  tsconfig.base.json                   # Strict shared TypeScript base config
```
