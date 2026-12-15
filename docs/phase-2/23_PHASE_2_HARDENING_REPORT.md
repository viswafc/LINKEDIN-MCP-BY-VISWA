# Phase 2.1 Hardening Report

## 1. Environment & PostgreSQL Provenance

- **Active Git Branch:** `main` (`bec2ac9` at Phase 2.1 entry, following owner instruction to consolidate Phase 1 and Phase 2 onto `main` and remove separate phase branches; PR #1 merged, PR #2 closed).
- **PostgreSQL Version:** `psql (PostgreSQL) 19.0`, `127.0.0.1:5432 - accepting connections`, Windows service `postgresql-x64-19` (`"C:\Program Files\PostgreSQL\19\bin\pg_ctl.exe" runservice -N "postgresql-x64-19" -D "C:\Program Files\PostgreSQL\19\data" -w`).
- **Provenance Verification:**
  - PostgreSQL 19.0 is the official major release (released November 19, 2026).
  - Authenticode signatures on `pg_ctl.exe` and `psql.exe` verified `Status: Valid`, signed by `EnterpriseDB Corporation` (official Windows installer distributor), `CompanyName: PostgreSQL Global Development Group`.
- **Migrations:** `npx prisma migrate status` confirmed both `20261215000000_init` and `20261215140500_phase2_auth_oauth` are applied cleanly to `linkedin_mcp_dev` and `linkedin_mcp_test`.

## 2. Security Defects Identified & Remediated

1. **TOCTOU Race in LinkedIn OAuth State Consumption (`apps/api/src/modules/linkedin/linkedin.service.ts`)**
   - **Defect:** `handleCallback` used `db.linkedInOAuthTransaction.update({ where: { id: txRecord.id } })`, allowing concurrent callbacks with the same `state` to pass the `consumedAt !== null` check before either wrote `consumedAt`.
   - **Fix:** Replaced with atomic `db.linkedInOAuthTransaction.updateMany({ where: { id: txRecord.id, consumedAt: null }, data: { consumedAt: new Date() } })` and rejected `count !== 1` with `400 INVALID_STATE`.
   - **Verification:** Concurrent `Promise.all` callback test in `apps/api/tests/integration/linkedin.live.test.ts` verified `[200, 400]`.

2. **TOCTOU Race & Missing Reuse Detection in OAuth 2.1 Authorization Code & Refresh Token Rotation (`apps/api/src/modules/oauth21/oauth21.service.ts`)**
   - **Defect:** `exchangeAuthorizationCode` and `rotateRefreshToken` used non-conditional `.update({ where: { id } })`, permitting concurrent code/refresh replay, and lacked refresh-token reuse / code-replay grant revocation.
   - **Fix:**
     - Atomic `updateMany({ where: { id: record.id, consumedAt: null } })` in `exchangeAuthorizationCode`, plus grant revocation + `AUTHORIZATION_DENIED` audit on code replay.
     - Atomic `updateMany({ where: { id: tokenRecord.id, rotatedAt: null, revokedAt: null } })` in `rotateRefreshToken`, plus full grant & refresh-token revocation + `AI_CLIENT_ACCESS_REVOKED` audit on refresh-token reuse.
     - Active user status check (`grant.user.status !== "ACTIVE"`) inside `tokenVerifier.verifyAccessToken`.
   - **Verification:** Live PostgreSQL tests in `apps/api/tests/integration/oauth21.mcp.live.test.ts`.

3. **TOCTOU Race in Email Verification & Password Reset Tokens (`apps/api/src/modules/auth/auth.service.ts`)**
   - **Defect:** `verifyEmail` and `resetPassword` used non-conditional `.update({ where: { id: record.id } })` inside `$transaction`.
   - **Fix:** Replaced with atomic `updateMany({ where: { id: record.id, consumedAt: null } })` checking `count === 1` inside `$transaction`.

4. **Production Environment Validation (`apps/api/src/config/env.ts`)**
   - **Fix:** Forbidden `EMAIL_DELIVERY_MODE=memory` in `NODE_ENV=production` and added startup base64 32-byte length validation whenever `CREDENTIAL_ENCRYPTION_KEY` is provided.

5. **Windows/CI Line-Ending Consistency (`.gitattributes`)**
   - **Defect:** `npm run format:check` failed on Windows checkouts due to CRLF conversion conflicting with `.prettierrc` (`endOfLine: "lf"`).
   - **Fix:** Added `.gitattributes` (`* text=auto eol=lf`) and normalized repository formatting.
