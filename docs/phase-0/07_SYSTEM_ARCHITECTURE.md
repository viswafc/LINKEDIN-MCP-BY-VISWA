# 07 — System Architecture

**Verification Date:** 2026-12-15

---

## 1. Technology Stack Evaluation

| Layer                  | Proposed Choice                                 | Alternatives Considered  | Decision & Justification                                                                                                                                                   |
| ---------------------- | ----------------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Language / Runtime** | TypeScript + Node.js (`>=20`, target LTS 22/24) | Python (FastMCP), Go     | **ACCEPT.** Official MCP TypeScript SDK is first-class; strict typing + shared Zod schemas across API, MCP, and React UI.                                                  |
| **HTTP Framework**     | Express 5 (or Express 4 LTS)                    | Fastify, Hono            | **ACCEPT (Express)** or Fastify. Express has native middleware examples in the official MCP TypeScript SDK and huge OAuth ecosystem.                                       |
| **MCP Transport**      | Streamable HTTP (`/mcp`)                        | Legacy HTTP/SSE, `stdio` | **ACCEPT.** Official MCP standard for remote multi-tenant clients; `stdio` unsuitable for remote SaaS.                                                                     |
| **API Fallback**       | REST + OpenAPI 3.1                              | GraphQL, gRPC            | **ACCEPT.** Simple JSON/HTTP fallback for Gemini API function-calling and custom agents.                                                                                   |
| **Database**           | PostgreSQL 16+                                  | SQLite, MySQL            | **ACCEPT.** Required for multi-tenant ACID transactions, row-level isolation, and `pg-boss` job persistence without Redis.                                                 |
| **ORM**                | Prisma                                          | Drizzle ORM, Knex        | **ACCEPT (Prisma)** with strict repository layer. Strong schema-first migrations and TypeScript types; Drizzle is a viable lighter alternative if cold-start size matters. |
| **Job Queue**          | `pg-boss`                                       | BullMQ (Redis), Temporal | **ACCEPT.** Uses existing PostgreSQL—eliminates Redis hosting cost ($0 extra infra) while providing durable, transactional job scheduling.                                 |
| **Validation**         | Zod                                             | Joi, TypeBox             | **ACCEPT.** Native to MCP TypeScript SDK and OpenAPI generation (`zod-to-openapi`).                                                                                        |
| **Web UI**             | React + Vite + Tailwind CSS                     | Next.js, plain SSR       | **ACCEPT.** Minimal SPA for onboarding, OAuth callbacks, approval confirmation, and account management; avoids SSR complexity.                                             |
| **Testing**            | Vitest + Supertest + MCP Inspector              | Jest                     | **ACCEPT.** Fast ESM-native TypeScript testing + official MCP Inspector for protocol compliance.                                                                           |
| **Packaging / CI**     | Docker + GitHub Actions                         | PM2, bare-metal          | **ACCEPT.** Portable self-hosting and automated lint, typecheck, test, and secret-scanning gates.                                                                          |

---

## 2. Architectural Style: Modular Monolith + Persistent Worker

A **modular monolith** backed by a single PostgreSQL database and a **co-located or separate `pg-boss` worker process** is chosen over microservices:

- Zero network hop or distributed-transaction overhead between drafts, approvals, and publishing.
- Lower hosting cost (1 web/API container + 1 worker or shared process in MVP; separable in production).
- Clean internal module boundaries allow future extraction if needed.

### Logical Modules

1. `config/` — Environment validation (Zod), feature flags, secrets loading.
2. `security/` — AES-256-GCM envelope/field encryption, Argon2id hashing, rate limiting, SSRF/XSS guards.
3. `auth/` — Web user sessions, OAuth 2.1 Authorization Server (DCR, PKCE, JWT/opaque tokens, `.well-known` metadata).
4. `linkedin/` — LinkedIn OAuth 2.0/OIDC client, Posts API client, Media APIs, capability/scope mapper, rate-limit tracker.
5. `mcp/` — Streamable HTTP server, OAuth bearer middleware, tool registry, `structuredContent` + `outputSchema` formatter.
6. `rest/` — OpenAPI-documented REST fallback endpoints sharing the same application services as MCP.
7. `drafts/` — Versioned draft CRUD and preview formatting.
8. `approvals/` — Approval request creation, content-hash binding, invalidation on edit, human confirmation handler.
9. `publishing/` — Idempotent publishing orchestrator, `OUTCOME_UNKNOWN` handling, `published_posts` recording.
10. `scheduling/` — `pg-boss` job enqueue/reschedule/cancel, UTC/timezone conversion, worker execution.
11. `media/` — Signed upload URLs, MIME/magic-byte validation, temporary object storage lifecycle.
12. `preferences/` — User tone, hashtags, and timezone settings.
13. `audit/` — Redacted immutable audit log writer.
14. `observability/` — Structured Pino/Winston logger with redaction, `/health`, `/ready`, metrics hooks.

---

## 3. Architecture Diagrams

### 3.1 System Context

```mermaid
flowchart LR
    U[User] -->|Browser: Onboard, Connect, Approve| Web[Minimal Web Control Plane]
    U -->|Natural Language| AI[AI Clients: Claude, ChatGPT, Cursor, VS Code, Gemini CLI]
    AI -->|Streamable HTTP + OAuth 2.1| MCP[LINKEDIN MCP BY VISWA]
    CA[Custom Agents] -->|REST / OpenAPI + OAuth 2.1| MCP
    Web --> MCP
    MCP -->|OAuth 2.0 + Posts/Media REST APIs| LI[Official LinkedIn Platform]
```

### 3.2 Container Architecture

```mermaid
flowchart TD
    subgraph Client_Tier["External Clients"]
        AIC[AI Clients / MCP Inspector]
        Browser[User Browser]
    end
    subgraph App_Platform["LINKEDIN MCP BY VISWA (Modular Monolith)"]
        API[Node.js + Express API & MCP Server]
        SPA[React + Tailwind Minimal UI]
        Worker[pg-boss Persistent Worker]
    end
    subgraph Data_Tier["Data & Storage"]
        PG[(PostgreSQL + pg-boss tables)]
        R2[(Object Storage / R2 - Phase 6)]
    end
    LI[LinkedIn REST APIs]

    Browser --> SPA
    SPA --> API
    AIC -->|HTTPS /mcp| API
    API --> PG
    API --> R2
    API --> LI
    Worker --> PG
    Worker --> R2
    Worker --> LI
```

### 3.3 Component Architecture

```mermaid
flowchart LR
    MCP[MCP Transport Layer] --> AuthZ[Auth & Tenant Guard]
    REST[REST / OpenAPI Layer] --> AuthZ
    WebAPI[Web Control Plane API] --> AuthZ
    AuthZ --> Drafts[Drafts Service]
    AuthZ --> Approvals[Approvals Service]
    AuthZ --> Pub[Publishing Service]
    AuthZ --> Sched[Scheduling Service]
    AuthZ --> Acct[Account & Permissions Service]
    Pub --> LI[LinkedIn Integration Client]
    Sched --> Boss[pg-boss Queue]
    Boss --> Pub
    Drafts --> Audit[Audit Logger]
    Approvals --> Audit
    Pub --> Audit
```

### 3.4 LinkedIn OAuth Sequence

```mermaid
sequenceDiagram
    actor User
    participant Web as Web UI / Server
    participant LI as LinkedIn OAuth/OIDC
    participant DB as PostgreSQL

    User->>Web: Click "Connect LinkedIn"
    Web->>Web: Generate state + nonce, store in session
    Web-->>User: Redirect to linkedin.com/oauth/v2/authorization
    User->>LI: Authenticate & consent (openid, profile, email, w_member_social)
    LI-->>Web: Callback with code + state
    Web->>Web: Verify state
    Web->>LI: POST /oauth/v2/accessToken (code, client_id, client_secret)
    LI-->>Web: 60-day access_token + id_token
    Web->>LI: GET /v2/userinfo
    LI-->>Web: sub (person ID), name, email
    Web->>DB: Encrypt token (AES-256-GCM) & upsert linked_accounts
    Web-->>User: Connected (expires in 60 days)
```

### 3.5 AI Client Authorization Sequence (OAuth 2.1)

```mermaid
sequenceDiagram
    participant AI as AI Client (Claude/Cursor/ChatGPT)
    participant MCP as MCP Server (/mcp)
    participant AS as Auth Server (/.well-known)
    actor User

    AI->>MCP: POST /mcp (unauthenticated)
    MCP-->>AI: 401 + WWW-Authenticate (resource_metadata)
    AI->>AS: GET /.well-known/oauth-protected-resource & oauth-authorization-server
    AI->>AS: POST /oauth/register (DCR, if dynamic)
    AI->>User: Open browser for OAuth 2.1 + PKCE (S256)
    User->>AS: Sign in & grant MCP scopes
    AS-->>AI: Authorization code
    AI->>AS: POST /oauth/token (code + code_verifier + resource)
    AS-->>AI: Audience-bound MCP access_token
    AI->>MCP: POST /mcp (Authorization: Bearer MCP_TOKEN)
    MCP-->>AI: 200 OK (tools/list)
```

### 3.6 Post Approval and Publishing Sequence

```mermaid
sequenceDiagram
    actor User
    participant AI as AI Client
    participant Server as MCP Server
    participant Web as Approval Page
    participant LI as LinkedIn Posts API

    User->>AI: "Publish my announcement draft"
    AI->>Server: call request_publication_approval(draft_id)
    Server->>Server: Create approval_request bound to draft_version + content_hash
    Server-->>AI: Return approval_url (status: AWAITING_APPROVAL)
    AI-->>User: Present preview + approval link
    User->>Web: Open approval_url, review exact text & target, click Approve
    Web->>Server: Mark approval APPROVED (user_id verified)
    User->>AI: "I approved it, publish now"
    AI->>Server: call publish_post(draft_id, approval_id)
    Server->>Server: Verify approval valid, unused, version/hash match
    Server->>LI: POST /rest/posts (LinkedIn-Version, Bearer LI_TOKEN)
    LI-->>Server: 201 Created (x-restli-id: urn:li:share:...)
    Server-->>AI: Verified published URN + URL
```

### 3.7 Scheduled Publishing Sequence

```mermaid
sequenceDiagram
    actor User
    participant AI as AI Client
    participant Server as MCP Server
    participant Boss as pg-boss / PostgreSQL
    participant Worker as Background Worker
    participant LI as LinkedIn Posts API

    User->>AI: "Schedule approved draft for 9 AM IST"
    AI->>Server: call schedule_post(draft_id, approval_id, scheduled_at)
    Server->>Server: Verify approval bound to draft_version + scheduled_at
    Server->>Boss: Enqueue job (UTC timestamp, idempotency_key)
    Note over Worker,Boss: At scheduled UTC time...
    Worker->>Boss: Claim job transactionally
    Worker->>Worker: Check token expiry & approval still valid
    alt Token valid
        Worker->>LI: POST /rest/posts
        LI-->>Worker: 201 Created
        Worker->>Boss: Mark PUBLISHED
    else Token expired
        Worker->>Boss: Mark REAUTHORIZATION_REQUIRED & notify user
    end
```

### 3.8 Account Disconnection Sequence

```mermaid
sequenceDiagram
    actor User
    participant Client as Web UI or AI Client
    participant Server as Application Server
    participant DB as PostgreSQL

    User->>Client: Disconnect LinkedIn account
    Client->>Server: disconnect_linkedin / POST /accounts/:id/disconnect
    Server->>DB: Begin Transaction
    Server->>DB: Cancel pending scheduled_posts for account
    Server->>DB: Delete encrypted_credentials for account
    Server->>DB: Mark linked_account DISCONNECTED
    Server->>DB: Write redacted audit_log entry
    Server->>DB: Commit Transaction
    Server-->>Client: Disconnected & tokens purged
```

### 3.9 Trust Boundaries and Data Flow

```mermaid
flowchart TB
    subgraph Untrusted["Untrusted Zone"]
        AI[AI Model / External Prompt Context]
        Ext[Public Internet]
    end
    subgraph DMZ["Edge / TLS Termination"]
        Proxy[HTTPS Reverse Proxy / Tunnel]
    end
    subgraph Trusted["Trusted Application Boundary"]
        OAuthGuard[OAuth 2.1 Audience & Tenant Guard]
        Domain[Drafts, Approvals, Publishing Domain]
        Crypto[AES-256-GCM Key Manager]
        DB[(PostgreSQL)]
    end
    subgraph External_Trusted["External Provider"]
        LI[LinkedIn API]
    end

    AI -->|Untrusted Tool Args| Proxy --> OAuthGuard
    OAuthGuard -->|Validated user_id| Domain
    Domain -->|Encrypted Tokens Only| Crypto --> DB
    Domain -->|Server-to-Server Bearer Token| LI
```
