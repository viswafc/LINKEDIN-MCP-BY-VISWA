# 05 — User Authentication

Implemented in [auth.service.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/auth/auth.service.ts) and [auth.routes.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/auth/auth.routes.ts).

```mermaid
sequenceDiagram
    actor User
    participant API as /api/v1/auth
    participant DB as PostgreSQL

    User->>API: POST /register (email, password>=12, displayName)
    API->>API: Normalize email + Argon2id hash
    API->>DB: Insert User (emailVerifiedAt=null) + EmailVerificationToken
    API-->>User: 201 Created + HttpOnly session cookie + CSRF token
```

- **Password Hashing:** Argon2id (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`).
- **Enumeration Resistance:** `POST /login` returns identical `401 Invalid email or password` for unknown emails and wrong passwords; `POST /password/forgot` returns generic `200 accepted`.
- **Email Delivery:** Isolated `EmailDeliveryAdapter` (`disabled` in production/default until SMTP is added; `memory` in automated tests). Accounts are never falsely marked verified.
