# 11 — AI-Client Authorization (OAuth 2.1)

Implemented in [oauth21.service.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/oauth21/oauth21.service.ts) and [oauth21.routes.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/oauth21/oauth21.routes.ts).

```mermaid
sequenceDiagram
    participant AI as AI Client
    participant Server as OAuth 2.1 + MCP Server
    participant DB as PostgreSQL

    AI->>Server: GET /.well-known/oauth-protected-resource/mcp & oauth-authorization-server
    AI->>Server: POST /oauth/register (RFC 7591 DCR)
    AI->>Server: POST /oauth/authorize (Session + PKCE S256 + RFC 8707 resource)
    Server->>DB: Store hashed AuthorizationCode
    AI->>Server: POST /oauth/token (code + code_verifier)
    Server-->>AI: 15m JWT access_token + rotating 30d refresh_token
```

- **Allowed Phase 2 Scopes:** `account:read`, `account:manage` (future scopes do not unlock unimplemented tools).
