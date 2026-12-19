# Authentication & Authorization

LINKEDIN MCP BY VISWA separates **three** distinct identity and authorization layers so no AI client ever receives LinkedIn passwords or LinkedIn OAuth tokens.

## 1. Application User Authentication

Users authenticate to the web control plane (`/account`) via one of two mechanisms:

- **Google Sign-In (OIDC):**
  - Endpoints: `GET /api/v1/auth/google/start` (`?mode=signin|link`), `GET /api/v1/auth/google/callback`, `DELETE /api/v1/auth/google/link`.
  - Scopes requested: strictly `openid email profile` (never Drive or unrelated Google APIs).
  - Security: PKCE `S256`, cryptographic `state` and `nonce` persisted in `google_oauth_transactions` (single-use atomic consumption), `id_token` verified against Google's JWKS (`https://www.googleapis.com/oauth2/v3/certs`) for issuer, audience, expiration, nonce, and `email_verified === true`.
  - **Anti-Takeover Guard:** Signing in with Google will **not** silently merge into an existing email/password account. Existing users must sign in with their password first and explicitly click **Link Google Account** in Account settings.
  - Passwordless Google accounts can delete their account by typing `DELETE` confirmation (`DELETE /api/v1/auth/account`).
- **Email & Password:**
  - Argon2id password hashing, `HttpOnly` + `SameSite=Lax` (`Secure` in production) server-managed sessions, idle & absolute timeouts, and constant-time `x-csrf-token` validation on all state-changing routes.
  - **Email Delivery Note:** When using a sandboxed email provider (e.g., Resend free tier without a custom verified domain), email verification and password reset emails can only be delivered to the provider's verified owner address. Public users should use **Continue with Google** unless a custom SMTP/Resend domain is configured.

## 2. LinkedIn Account Authorization

- Endpoints: `POST /api/v1/linkedin/connect`, `GET /api/v1/linkedin/oauth/callback`, `GET /api/v1/linkedin/accounts`, `DELETE /api/v1/linkedin/accounts/:accountId`.
- Scopes: `openid`, `profile`, `email`, `w_member_social` (configurable via `LINKEDIN_SCOPES`).
- LinkedIn access/refresh tokens are encrypted at rest with **AES-256-GCM** using per-record Associated Authenticated Data (`user:${userId}|account:${accountId}|v${keyVersion}`) and never returned in any API or MCP response.
- Disconnecting a LinkedIn account deletes its encrypted credentials and cancels active `SCHEDULED` jobs for that account.

## 3. AI-Client OAuth 2.1 (MCP Authorization)

- **Discovery Endpoints:**
  - `GET /.well-known/oauth-protected-resource` and `GET /.well-known/oauth-protected-resource/mcp` (RFC 9728)
  - `GET /.well-known/oauth-authorization-server` (RFC 8414)
  - `GET /.well-known/jwks.json` (RS256/ES256 public keys with rotation support)
- **Client Registration:** Supports Client ID Metadata Documents (CIMD) and Dynamic Client Registration (`POST /oauth/register`, RFC 7591).
- **Flow:** Authorization Code + mandatory PKCE `S256` + RFC 8707 `resource` indicator validation + interactive human consent (`GET/POST /oauth/authorize`).
- **Tokens & Replay Protection:** Short-lived asymmetric JWT access tokens (`aud` bound to `MCP_RESOURCE_URL`), single-use authorization codes (replay revokes the grant), rotating refresh tokens with reuse detection, and RFC 7009 revocation (`POST /oauth/revoke`).
- **MCP Scopes:** `account:read`, `account:manage`, `draft:read`, `draft:write`, `publish:request`, `publish:execute`, `schedule:manage`.
