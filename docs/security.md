# Security Architecture & Threat Controls

For vulnerability disclosure instructions, see [SECURITY.md](../SECURITY.md).

## Core Security Controls

| Layer                             | Implementation                                                                                                                                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Credential Vault**              | LinkedIn OAuth tokens encrypted with AES-256-GCM and bound to per-record AAD (`user:${userId}\|account:${accountId}\|v${keyVersion}`). Never returned in API or MCP responses.                                                           |
| **Application Auth**              | Argon2id password hashing, SHA-256 hashed session tokens in `HttpOnly` + `SameSite=Lax` (`Secure` in production) cookies, constant-time CSRF (`x-csrf-token`) on all web mutations.                                                      |
| **Google Sign-In OIDC**           | Strict `openid email profile` scopes, PKCE `S256`, atomic single-use `state` & `nonce`, JWKS signature verification, `email_verified === true` enforcement, and anti-takeover blocking of silent email auto-linking.                     |
| **MCP OAuth 2.1**                 | Asymmetric JWT signing (`RS256`/`ES256`) with JWKS rotation, mandatory PKCE `S256`, RFC 8707 `resource` audience binding, single-use auth codes, refresh-token reuse detection, RFC 7009 revocation, and strict redirect URI validation. |
| **Multi-Tenant Isolation**        | All queries filter by authenticated `ownerUserId` / `userId`; cross-tenant access fails closed with `404` / `403`.                                                                                                                       |
| **MCP Endpoint Hardening**        | Host-header and `Origin` allowlists (`MCP_ALLOWED_HOSTS`), rate limiting (`express-rate-limit`), and scope enforcement per tool.                                                                                                         |
| **Database Privilege Separation** | Separate `linkedin_mcp_migrator` (DDL/migrations) and `linkedin_mcp_app` (runtime DML only) PostgreSQL roles.                                                                                                                            |
| **Publishing Safety**             | Immutable `contentHash` approvals, `Idempotency-Key` deduplication, atomic job lease claiming, and fail-closed media validation.                                                                                                         |
| **Supply Chain & Secrets**        | Automated `gitleaks` secret scanning, `npm audit`, TypeScript strict mode, ESLint, and Prettier enforced in GitHub Actions CI.                                                                                                           |

## Production Fail-Closed Checks

In `NODE_ENV=production`, `parseEnv()` (`apps/api/src/config/env.ts`) rejects startup if:

- `SESSION_SECRET`, `JWT_SIGNING_SECRET`, or `CREDENTIAL_ENCRYPTION_KEY` are missing or weak.
- `APP_BASE_URL` or `WEB_BASE_URL` do not use HTTPS.
- `MCP_ENABLED=true` with `MCP_REQUIRE_AUTH=false`.
- `EMAIL_DELIVERY_MODE=memory` is left enabled in production.
