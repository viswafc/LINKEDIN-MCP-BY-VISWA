# 16 — Phase 2 Security Threat Model (STRIDE)

| Threat                                | Control Implemented                                                                                                                      | Residual Risk                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| **Brute-Force / Credential Stuffing** | Auth endpoint rate limiting (`20/min` prod/dev), Argon2id (`19 MiB`) hashing, generic `401` responses.                                   | Low (add CAPTCHA/lockout if public SaaS scales). |
| **Session Fixation / Hijacking**      | Prior session revoked on login; `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies; 1h idle / 7d absolute timeouts.                     | Low.                                             |
| **CSRF**                              | `x-csrf-token` verified with `timingSafeEqual` against hashed session token on all state-changing browser routes.                        | Very Low.                                        |
| **OAuth State Replay / Hijack**       | Single-use hashed `state` bound to `userId` + `sessionId` (10m TTL); `403` on cross-user callback.                                       | Very Low.                                        |
| **Account Reassignment**              | `@@unique([provider, providerSubject])` blocks connecting an already-owned LinkedIn `sub` to another user (`409`).                       | Very Low.                                        |
| **Token Theft / Tampering**           | AES-256-GCM with 12B random IV + 16B tag + AAD `userId:accountId:keyVer`; zero tokens in API/MCP/logs.                                   | Very Low.                                        |
| **Unauthenticated Public MCP**        | `MCP_REQUIRE_AUTH=true` enforced in `NODE_ENV=production`; `jose` JWT verified for `iss`, `aud`, `exp`, and active `AuthorizationGrant`. | Very Low.                                        |
