# 08 — LinkedIn OAuth 2.0 / OIDC Implementation

Implemented in [linkedinProvider.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/linkedin/linkedinProvider.ts) and [linkedin.service.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/linkedin/linkedin.service.ts).

```mermaid
sequenceDiagram
    actor User
    participant API as /api/v1/linkedin
    participant LI as LinkedIn OAuth/OIDC
    participant DB as PostgreSQL

    User->>API: POST /connect (Session + CSRF)
    API->>DB: Store single-use LinkedInOAuthTransaction (stateHash, userId, sessionId)
    API-->>User: authorizeUrl
    User->>LI: Consent
    LI-->>API: GET /oauth/callback?code=...&state=...
    API->>DB: Verify stateHash, expiry, same userId & sessionId; mark consumed
    API->>LI: POST /oauth/v2/accessToken (10s timeout, no blind retry)
    API->>LI: GET /v2/userinfo
    API->>DB: Encrypt token (AES-256-GCM) & upsert LinkedAccount
```
