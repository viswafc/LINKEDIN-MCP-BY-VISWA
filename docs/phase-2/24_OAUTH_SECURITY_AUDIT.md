# OAuth & Authentication Security Audit (Phase 2.1)

## 1. Domain A — Application User Authentication (`auth.service.ts`, `auth.routes.ts`, `requireAuth.ts`)

- **Password Hashing:** Argon2id (`@node-rs/argon2`) with explicit memory/time/parallelism parameters and per-password random salts; long passphrases supported.
- **Registration & Login:** Email normalization (`trim().toLowerCase()`), generic `"Invalid email or password"` on bad email or password (account enumeration resistance), `403 FORBIDDEN` on `DISABLED` accounts, and rate limiting on `/register`, `/login`, `/verify-email`, `/password/forgot`, `/password/reset`.
- **Sessions & CSRF:** Cryptographically random opaque session tokens (`32` bytes) and CSRF tokens (`24` bytes) stored as SHA-256 hashes (`UserSession.tokenHash`, `csrfTokenHash`). Login revokes any prior session token (`session fixation` protection). Idle and absolute session timeouts enforced; `HttpOnly`, `SameSite=Lax`, and `Secure` (in `production`) cookie flags applied.
- **Email Verification & Password Recovery:** Single-use tokens hashed before storage; `verifyEmail` and `resetPassword` use atomic `updateMany(..., { consumedAt: null })` and `resetPassword` revokes all active user sessions. When `EMAIL_DELIVERY_MODE=disabled`, password recovery fails safely with `503 CONFIGURATION_UNAVAILABLE`; `memory` adapter is forbidden in `production`.

## 2. Domain B — LinkedIn OAuth 2.0 / OIDC (`linkedinProvider.ts`, `linkedin.service.ts`)

- **Configuration:** Fixed allowlisted HTTPS endpoints (`https://www.linkedin.com/oauth/v2/authorization`, `https://www.linkedin.com/oauth/v2/accessToken`, `https://api.linkedin.com/v2/userinfo`) with 10s `AbortSignal.timeout`.
- **State & Ownership:** `LinkedInOAuthTransaction` binds `stateHash` and `nonceHash` to `(userId, sessionId)` with 10-minute expiration and atomic single-use `updateMany({ where: { id, consumedAt: null } })`. `LinkedAccount` enforces `@@unique([provider, providerSubject])` and rejects cross-user silent reassignment (`409 CONFLICT`).
- **Identity Limitation:** Primary identity resolution uses `/v2/userinfo` over TLS with the exchanged access token; `id_token` JWKS signature/`nonce` verification is not yet implemented and should be added before relying on `id_token` claims directly.

## 3. Domain C — AI Client OAuth 2.1 Authorization Server Audit (`oauth21.service.ts`, `oauth21.routes.ts`)

- **Implementation Type:** **Custom-built** OAuth 2.1 / MCP authorization layer using `@modelcontextprotocol/express` (`mcpAuthMetadataRouter`, `requireBearerAuth`) and `jose` (`HS256` JWTs) backed by Prisma (`OAuthClient`, `AuthorizationCode`, `AuthorizationGrant`, `RefreshToken`).
- **Verified Controls:**
  - Protected Resource Metadata (`/.well-known/oauth-protected-resource/mcp`) and Authorization Server Metadata (`/.well-known/oauth-authorization-server`).
  - PKCE `S256` mandatory (`plain` rejected), exact `redirect_uri` matching, HTTPS-or-localhost redirect URI policy, resource indicator (`resource`) binding, and least-privilege scopes (`account:read`, `account:manage`).
  - Atomic single-use authorization codes with replay-triggered grant revocation; atomic refresh-token rotation with reuse-triggered grant revocation; `verifyAccessToken` checks JWT `iss`, `aud`, `exp`, active `AuthorizationGrant`, and `User.status === "ACTIVE"`.
  - LinkedIn access tokens cannot be accepted as MCP bearer tokens (validated via separate `JWT_SIGNING_SECRET`, `iss`, `aud`, and `grant_id`).
- **Remaining Gaps (Why External Public MCP Remains Disabled):**
  1. `POST /oauth/authorize` is a session-authenticated JSON endpoint rather than a standard browser `GET /oauth/authorize` consent screen.
  2. `POST /oauth/register` is open unauthenticated Dynamic Client Registration without abuse/quota controls.
  3. Access tokens use symmetric `HS256` rather than asymmetric `RS256`/`ES256` with a public JWKS endpoint.
  4. **Decision:** Keep MCP access local-only (`MCP_ALLOWED_HOSTS=127.0.0.1,localhost`) and do not expose an external public Authorization Server until replaced by a maintained OIDC/OAuth 2.1 provider or hardened consent UI.

## 4. Credential Vault Audit (`credentialVault.ts`)

- **Algorithm:** AES-256-GCM (`node:crypto`) with 32-byte keys, 12-byte `randomBytes(12)` IVs per encryption, 16-byte authentication tags, and AAD bound to `${userId}:${linkedAccountId}:${keyVersion}`.
- **Isolation & Rotation:** Tampered ciphertext, tampered auth tags, mismatched AAD (cross-user/cross-account), and missing key versions all throw without leaking plaintext. Key rotation supported via `previousKeys` map. Disconnection atomically deletes `EncryptedCredential` rows and marks `LinkedAccount.status = "DISCONNECTED"`.
