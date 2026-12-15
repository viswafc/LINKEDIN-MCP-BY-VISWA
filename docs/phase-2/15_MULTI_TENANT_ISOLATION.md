# 15 — Multi-Tenant Isolation

```mermaid
flowchart TB
    Req[Authenticated Request] -->|Verified Session or OAuth2.1 JWT sub| UserCtx[Server-Derived userId]
    UserCtx -->|WHERE userId = authenticatedUserId| Repo[Prisma Repository Queries]
    UserCtx -->|AAD userId:accountId:keyVersion| Vault[AES-256-GCM Vault]
    UserCtx -->|userId + sessionId match| OAuthTx[LinkedIn OAuth Callback]
```

- Verified in [linkedin.live.test.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/tests/integration/linkedin.live.test.ts): User B cannot hijack User A's OAuth state (`403`), connect User A's LinkedIn subject (`409`), view User A's account/permissions (`404`), or disconnect User A's account (`404`).
