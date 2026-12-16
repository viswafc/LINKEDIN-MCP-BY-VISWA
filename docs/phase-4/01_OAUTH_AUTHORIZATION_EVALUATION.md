# OAuth 2.1 Authorization Server Evaluation & Migration Strategy (ADR-004)

**Status:** `ACCEPTED — IMPLEMENTED (Asymmetric RS256/ES256 + JWKS + Key Rotation)`

## 1. Options Evaluated

1. **`oidc-provider` (`panva/node-oidc-provider`)**
   - **Pros:** Battle-tested RFC/OIDC state machines, built-in JWKS rotation, PKCE, resource indicators, refresh-token rotation, and revocation.
   - **Cons for This Architecture:** Built on Koa (`provider.callback()`), requires implementing a 15+-model Prisma adapter (`Session`, `Interaction`, `Grant`, `AccessToken`, `RefreshToken`, `AuthorizationCode`, `Client`, etc.), and introduces a separate OIDC cookie/interaction lifecycle that conflicts with our existing Express `UserSession` + CSRF architecture. MCP authorization (RFC 9728 / RFC 8414 / OAuth 2.1) does not require OIDC ID tokens.
2. **External SaaS IdP (Auth0 / WorkOS / Keycloak)**
   - **Pros:** Offloads authorization server operations.
   - **Cons:** Introduces mandatory external hosting or paid SaaS dependencies, conflicting with the self-hostable, zero-paid-service requirement.
3. **`@modelcontextprotocol/express` + `jose` (`panva/jose`) Asymmetric OAuth 2.1 Authorization Server (Selected)**
   - **Pros:** Zero new external dependencies (`jose` `^6.3.1` and `@modelcontextprotocol/express` `^2.0.2` are already installed); integrates directly with our Express `UserSession` + CSRF + `requireSession` middleware and PostgreSQL Prisma schema; supports `RS256` (default 2048-bit RSA) and `ES256` (ECDSA P-256) with AES-256-GCM encrypted private keys at rest (`credentialVault`), `/.well-known/jwks.json` discovery, zero-downtime key rotation (`ACTIVE` → `VERIFY_ONLY` → `RETIRED`), RFC 7009 token revocation (`/oauth/revoke`), RFC 7591 DCR, RFC 7636 PKCE `S256`, and RFC 8707 resource indicators.

## 2. Migration Strategy (Legacy HS256 → Asymmetric RS256/ES256)

1. **Preserve Existing Data:** Existing `User`, `LinkedAccount`, `EncryptedCredential`, `PostDraft`, `Publication`, `OAuthClient`, `AuthorizationGrant`, and `RefreshToken` records remain untouched.
2. **Encrypted Signing Key Storage:** Asymmetric keypairs are stored in `oauth_signing_keys` with private JWKs encrypted using `credentialVault` (AES-256-GCM with AAD `oauth_signing_key:<kid>`).
3. **Graceful Token Migration:** `tokenVerifier` verifies bearer JWTs exclusively against asymmetric `ACTIVE` and `VERIFY_ONLY` keys from the PostgreSQL JWKS store (`algorithms: ["RS256", "ES256"]`). Any legacy HS256 access token is rejected with `401 invalid_token`, prompting compliant MCP clients to transparently exchange their existing `refresh_token` (or re-authorize) for an asymmetric `RS256`/`ES256` access token.
4. **Local-Only Boundary Preserved:** `MCP_ALLOWED_HOSTS` remains restricted to `127.0.0.1:3000,localhost:3000` by default; public MCP exposure remains disabled until explicitly configured for an HTTPS host.
