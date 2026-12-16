# OAuth 2.1 Authorization Server Evaluation (ADR-004)

## Options Evaluated

1. **Maintained library (`oidc-provider` by panva) or external SaaS IdP (Auth0 / WorkOS / Keycloak)**
   - **Pros:** Battle-tested RFC/OIDC state machines, dynamic key rotation (`JWKS`), asymmetric RS256/ES256 signing.
   - **Cons for Local/Self-Hosted MVP:** `oidc-provider` adds full OIDC IdP complexity and a custom Prisma adapter surface; external IdPs introduce third-party account dependencies/potential costs for self-hosters.
2. **Strengthened `@modelcontextprotocol/express` Resource Server + Local PostgreSQL OAuth 2.1 Layer (Selected for Phase 4 Local/Self-Hosted Operation)**
   - Uses official `@modelcontextprotocol/express` (`mcpAuthMetadataRouter`, `requireBearerAuth` RFC 9728 / RFC 8414) for resource protection.
   - Strengthened with strict scope allowlisting, JWT-to-DB-grant scope intersection, rate limiting on DCR/token endpoints, atomic PKCE `S256` & refresh token rotation, and `GET /oauth/authorize` consent verification.
   - **Boundary Preserved:** Unverified public multi-tenant MCP exposure remains disabled (`MCP_ALLOWED_HOSTS=127.0.0.1,localhost`). Before any future public deployment, migrate the AS to `oidc-provider` with PostgreSQL adapter or an external OIDC provider with asymmetric `RS256`/`ES256` + JWKS.
