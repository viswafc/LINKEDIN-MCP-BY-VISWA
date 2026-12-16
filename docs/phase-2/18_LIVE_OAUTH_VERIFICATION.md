# 18 — Live LinkedIn OAuth Verification (Gate C)

- **Status:** **PASS (Verified 2026-12-16)**
- **Environment:** Native PostgreSQL 19.0 (`linkedin_mcp_dev`), Backend (`http://127.0.0.1:3000`), Frontend (`http://127.0.0.1:5173`).
- **Live Consent & Callback:** Owner completed LinkedIn OAuth 2.0/OIDC consent in the browser and returned to `http://127.0.0.1:3000/api/v1/linkedin/oauth/callback`.
- **Verified Outcomes (Sanitized):**
  - `LinkedAccount.status`: `CONNECTED`
  - `LinkedAccount.grantedScopes`: `openid`, `profile`, `email`, `w_member_social`
  - Provider Identity (`/v2/userinfo`): `displayName`, `email`, and `providerSubject` resolved and persisted (`hasDisplayName: true`, `hasEmail: true`, `hasProviderSubject: true`).
  - `EncryptedCredential`: `status: ACTIVE`, `keyVersion: 1`, AES-256-GCM (`ivLen: 12`, `tagLen: 16`, `cipherLen: 350`), `hasRefreshToken: false` (LinkedIn did not issue a refresh token; `tokenExpiresAt` ~60 days).
  - `LinkedInOAuthTransaction`: `consumedAt` recorded (single-use state enforced).
  - `AuditLog`: `LINKEDIN_CONNECTION_STARTED` (`SUCCESS`) and `LINKEDIN_CONNECTION_SUCCEEDED` (`SUCCESS`) recorded; `0` secrets/tokens leaked in API logs.
- **Note on Publishing:** Granting `w_member_social` confirms OAuth permission only; actual post publishing remains unimplemented and unauthorized until Phase 3.
