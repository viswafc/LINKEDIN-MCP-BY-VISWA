# 13 — Phase 2 API Reference

## Authentication (`/api/v1/auth`)

- `POST /register` — Create user (Argon2id), issue `HttpOnly` session + CSRF token.
- `POST /login` — Verify credentials, rotate prior session, issue session + CSRF token.
- `GET /me` — Return authenticated `UserProfile`.
- `POST /logout` / `POST /logout-all` — Revoke current or all sessions (Session + CSRF).
- `POST /verify-email` — Consume one-time email verification token.
- `POST /password/forgot` / `POST /password/reset` — Request & complete reset (revokes all sessions).

## LinkedIn OAuth & Accounts (`/api/v1/linkedin`)

- `POST /connect` — Initiate single-use LinkedIn OAuth transaction (Session + CSRF).
- `GET /oauth/callback` — Validate state/session, exchange code, encrypt token, upsert `LinkedAccount`.
- `GET /accounts` / `GET /accounts/:accountId` / `GET /accounts/:accountId/permissions` — Owner-scoped metadata.
- `POST /accounts/:accountId/reauthorize` / `DELETE /accounts/:accountId` — Reauthorize or disconnect (Session + CSRF).

## AI-Client OAuth 2.1

- `GET /.well-known/oauth-protected-resource/mcp` & `/.well-known/oauth-authorization-server`
- `POST /oauth/register`, `POST /oauth/authorize`, `POST /oauth/token`, `GET /api/v1/oauth/grants`, `DELETE /api/v1/oauth/grants/:grantId`
