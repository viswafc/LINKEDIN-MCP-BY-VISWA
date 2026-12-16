# Phase 7 — Operations: Backup, Restore, Retention & Key Rotation

## 1. PostgreSQL Backup & Restore

```bash
# Compressed custom-format backup
pg_dump "$MIGRATE_DATABASE_URL" --format=custom --no-owner --no-acl --file="linkedin_mcp_$(date +%Y%m%d_%H%M%S).dump"

# Clean restore into an isolated target database
pg_restore --dbname="$TARGET_DATABASE_URL" --clean --if-exists --no-owner --no-acl linkedin_mcp_YYYYMMDD_HHMMSS.dump
npx prisma migrate deploy
```

## 2. Data Retention & Cleanup Schedule

| Table / Record                 | Policy                      | Mechanism                                                                                                                                    |
| ------------------------------ | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `user_sessions`                | Revoked / expired sessions  | `expiresAt` / `absoluteExpiresAt` enforced on every auth check; safe periodic prune where `absolute_expires_at < NOW() - INTERVAL '30 days'` |
| `media_assets` (`INITIALIZED`) | Abandoned uploads (`> 24h`) | Automated `MediaService.cleanupAbandonedMedia()` executed alongside scheduler worker ticks                                                   |
| `post_drafts` / `publications` | User-controlled deletion    | Account deletion (`DELETE /api/v1/auth/account` with password confirmation) removes user & cascades/deletes owned rows                       |
| `linkedin_accounts` disconnect | Credential removal          | `DELETE /api/v1/linkedin/accounts/:accountId` deletes encrypted tokens & cancels active `SCHEDULED` jobs                                     |
| `audit_logs`                   | Non-PII security ledger     | Retain 90–365 days per compliance needs; `user_id` becomes `NULL` (`ON DELETE SET NULL`) upon user deletion                                  |

## 3. Encryption Key Rotation Procedure

1. Keep existing ciphertext encrypted under `CREDENTIAL_ENCRYPTION_KEY_VERSION=N` offline backup.
2. Load old key (`vN`) and new 32-byte base64 key (`vN+1`) into an isolated maintenance script.
3. For each row in `encrypted_credentials`: decrypt using AAD `user:${userId}|account:${accountId}|v${N}`, re-encrypt with `v${N+1}` AAD, and atomically update `keyVersion = N + 1`.
4. Update `CREDENTIAL_ENCRYPTION_KEY` and `CREDENTIAL_ENCRYPTION_KEY_VERSION` in production secrets and restart API replicas.
