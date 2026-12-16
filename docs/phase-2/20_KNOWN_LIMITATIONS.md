# 20 — Known Limitations & Technical Debt

1. **No LinkedIn Refresh Token:** LinkedIn did not issue a refresh token during live Gate C consent (`hasRefreshToken: false`); when the ~60-day access token expires, the user must reauthorize (`REAUTHORIZATION_REQUIRED`).
2. **Email Delivery Adapter:** Currently `disabled` by default (`memory` in tests, forbidden in `production`); SMTP/transactional email provider is needed before public SaaS user verification/password recovery.
3. **Custom OAuth 2.1 Authorization Layer:** `POST /oauth/authorize` is a session-authenticated JSON endpoint rather than a browser HTML consent screen, `/oauth/register` is open DCR, and `HS256` JWTs are used instead of asymmetric JWKS. External public MCP exposure remains disabled until replaced by a maintained OIDC/OAuth 2.1 provider or hardened consent UI.
4. **LinkedIn `id_token` Verification:** Primary identity resolution uses `/v2/userinfo` over TLS with the exchanged access token; `id_token` JWKS signature/`nonce` verification is not yet implemented.
5. **Docker Runtime:** Still `NOT RUN` locally (Docker Desktop is not installed; native PostgreSQL 19.0 is used).
