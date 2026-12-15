# 03 — Authentication Architecture (Three Security Domains)

```mermaid
flowchart LR
    Browser[User Browser] -->|Domain A: HttpOnly Session Cookie + CSRF| API[Express API]
    AIClient[AI Client] -->|Domain C: OAuth 2.1 Bearer JWT + PKCE| MCP[MCP /mcp Endpoint]
    API -->|Domain B: AES-256-GCM Encrypted Token| Vault[(PostgreSQL Vault)]
    API -->|Server-to-Server OAuth 2.0/OIDC| LinkedIn[LinkedIn APIs]
```

- **Domain A (Application User Auth):** Server-managed PostgreSQL sessions (`UserSession`), Argon2id (`@node-rs/argon2`), `HttpOnly`/`SameSite=Lax` cookies, CSRF header validation (`x-csrf-token`).
- **Domain B (LinkedIn Authorization):** Confidential OAuth 2.0/OIDC client (`LinkedInOAuthTransaction`, `LinkedAccount`, `EncryptedCredential`), tokens encrypted at rest and never exposed to browsers or AI clients.
- **Domain C (AI-Client Authorization):** OAuth 2.1 + PKCE (`S256`) + DCR (`RFC 7591`) + Protected Resource Metadata (`RFC 9728`) using `jose` JWTs bound to `iss`, `aud` (`MCP_RESOURCE_URL`), and revocable `AuthorizationGrant` records.
