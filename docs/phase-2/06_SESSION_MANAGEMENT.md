# 06 — Session Management

Implemented in [auth.service.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/modules/auth/auth.service.ts) and [requireAuth.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/middleware/requireAuth.ts).

```mermaid
stateDiagram-v2
    [*] --> Active: Register / Login
    Active --> Active: Sliding idle window (1h)
    Active --> Rotated: Re-login revokes prior session
    Active --> Revoked: Logout / Logout-all / Password Reset
    Active --> Expired: Idle (1h) or Absolute (7d) timeout
```

- **Cookies:** `HttpOnly`, `SameSite=Lax`, `Secure` when `NODE_ENV=production`.
- **CSRF Protection:** State-changing endpoints validate `x-csrf-token` against hashed `csrfTokenHash` in `UserSession` using `timingSafeEqual`.
