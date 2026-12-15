# 10 — Token Lifecycle & Account Disconnection

- **60-Day Token Expiry:** Standard LinkedIn apps do not receive refresh tokens. `computeEffectiveStatus()` automatically reports `REAUTHORIZATION_REQUIRED` once `tokenExpiresAt <= now()`.
- **Disconnection:** `DELETE /api/v1/linkedin/accounts/:accountId` deletes `EncryptedCredential`, marks `LinkedAccount` as `DISCONNECTED`, records `LINKEDIN_ACCOUNT_DISCONNECTED`, and informs the user that LinkedIn-side consent must be revoked in LinkedIn Permitted Services settings.

```mermaid
sequenceDiagram
    actor User
    participant API as /api/v1/linkedin/accounts/:id
    participant DB as PostgreSQL

    User->>API: DELETE (Session + CSRF + Ownership Check)
    API->>DB: Delete EncryptedCredential & set status=DISCONNECTED
    API->>DB: Write LINKEDIN_ACCOUNT_DISCONNECTED AuditLog
    API-->>User: 200 Disconnected + provider revocation notice
```
