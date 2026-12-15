# 04 — Database Schema & Migrations

Schema defined in [prisma/schema.prisma](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma/schema.prisma); migration applied in [20261215140500_phase2_auth_oauth](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/prisma/migrations/20261215140500_phase2_auth_oauth/migration.sql).

```mermaid
erDiagram
    User ||--o{ UserSession : owns
    User ||--o{ LinkedAccount : owns
    User ||--o{ LinkedInOAuthTransaction : initiates
    User ||--o{ AuthorizationGrant : grants
    User ||--o{ AuditLog : generates
    LinkedAccount ||--|| EncryptedCredential : secures
    OAuthClient ||--o{ AuthorizationGrant : receives
    AuthorizationGrant ||--o{ RefreshToken : rotates
```

- **Ownership Policy:** `LinkedAccount` enforces `@@unique([provider, providerSubject])` so one LinkedIn account cannot be silently reassigned to another user (`409 CONFLICT` on cross-user attempt).
