# System Architecture

LINKEDIN MCP BY VISWA is a TypeScript modular monolith built as an npm workspace monorepo (`packages/shared`, `apps/api`, `apps/web`) backed by PostgreSQL and Prisma ORM.

## High-Level Topology

```
AI Clients (ChatGPT, Claude, Cursor, VS Code, Gemini CLI)
   │  Streamable HTTP (/mcp) + OAuth 2.1 (PKCE S256, RS256/ES256 JWKS, RFC 9728/8414, DCR, CIMD)
   ▼
Express 5 Backend (apps/api)
   ├── Auth & Sessions (Argon2id, HttpOnly cookies, CSRF, Google OIDC)
   ├── LinkedIn OAuth & Vault (AES-256-GCM encrypted credentials)
   ├── MCP Server (28 scoped tools, host/origin allowlists, bearer JWT verification)
   ├── Publishing Engine (draft versions, approvals, idempotency, LinkedIn Posts & Images APIs)
   ├── Media Pipeline (chat/URL/Base64/upload ingestion, WebP/PDF->PNG conversion, S3/local storage)
   └── Durable Scheduler (PostgreSQL atomic lease claiming & crash recovery)
   │
   ├──► PostgreSQL 16+ (Prisma 7)
   ├──► S3-Compatible Object Storage (e.g., Backblaze B2 / Cloudflare R2) or Local Storage
   └──► LinkedIn OAuth 2.0 / OIDC & Posts/Images REST APIs

Web Control Plane (apps/web — React 19, Vite, Tailwind CSS)
   └── Served statically by Express in production (`dist/`) or Vite dev server (`:5173`)
```

## Monorepo Layout

| Package / App          | Path               | Purpose                                                                                             |
| ---------------------- | ------------------ | --------------------------------------------------------------------------------------------------- |
| `@linkedin-mcp/shared` | `packages/shared/` | Shared Zod schemas, constants, error types, and API contracts                                       |
| `@linkedin-mcp/api`    | `apps/api/`        | Express 5 REST API, OAuth 2.1 AS, Streamable HTTP MCP server, Prisma client, background scheduler   |
| `@linkedin-mcp/web`    | `apps/web/`        | React 19 + Vite control plane (Landing, Integrations, Account, Publishing, Calendar & Media, Legal) |
| Database               | `prisma/`          | `schema.prisma` and ordered SQL migrations                                                          |

## Key Design Decisions

1. **Zero Mandatory Paid AI API:** Content generation happens in the user's connected AI assistant. The server handles authentication, encrypted LinkedIn token storage, media processing, approvals, scheduling, and publishing.
2. **Modular Monolith:** Single deployable container (`Dockerfile` `api` stage) serves both the API/MCP server and the built React frontend (`apps/web/dist`), avoiding multi-service overhead on free-tier hosting.
3. **Strict Domain Separation:** Application login (email/password or Google OIDC), LinkedIn OAuth (`openid profile email w_member_social`), and AI-client OAuth 2.1 (`/oauth/*`) are isolated across separate tables, flows, and tokens.
4. **Durable Database-Backed State:** Authorization codes, refresh tokens, OAuth signing keys, draft versions, publication attempts, idempotency keys, media assets, and scheduled jobs are all persisted in PostgreSQL.
