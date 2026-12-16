# Security & Human Approval Gateway

## 1. Core Security Controls

1. **Default-Off & Test-Hardened Live Publishing Guard (`LINKEDIN_LIVE_PUBLISH_ENABLED`)**
   - Defaults to `"false"` across `.env.example`, `env.ts`, and test configs.
   - `PublishingService` rejects any live HTTP `LinkedInPublishingProvider` (`isLiveHttpProvider: true`) call whenever `!config.LINKEDIN_LIVE_PUBLISH_ENABLED || config.NODE_ENV === "test"`, returning HTTP `403 CAPABILITY_UNAVAILABLE`. Automated tests and GitHub Actions CI can never execute real LinkedIn publications even if misconfigured.

2. **Immutable Content Hashing (`canonicalIntent.ts`)**
   - Normalizes line endings (`\r\n` -> `\n`) and computes SHA-256 over canonical JSON `{ operation: "PUBLISH_PERSONAL_TEXT_POST", ownerUserId, linkedAccountId, providerAuthorUrn, draftId, draftVersionId, text, visibility }`.
   - `PublicationApproval` binds `approvedContentHash` to the exact `(draftId, draftVersionId, linkedAccountId, providerSubject, visibility, text)`. `PublishingService` recomputes and compares `intentHash` inside the reservation transaction.

3. **Approval Lifecycle & Auto-Revocation**
   - Approvals require `confirmExactContent: true` and expire after `PUBLICATION_APPROVAL_TTL_SECONDS` (default `300s`).
   - Editing or restoring a draft automatically revokes any `PENDING` approvals for that draft.
   - Consuming an approval uses an atomic conditional update (`updateMany` where `status = "PENDING"` and `ownerUserId = input.userId`), backed by a PostgreSQL row lock so concurrent requests with distinct `idempotencyKey`s cannot consume the same approval twice (`Publication.approvalId` also carries `@unique`).

4. **Idempotency, Concurrency & Crash Recovery**
   - `(ownerUserId, idempotencyKey)` is unique in `idempotency_records`.
   - Replaying the same `idempotencyKey` with the same `approvalId` returns the persisted `Publication` without re-calling LinkedIn.
   - Reusing the same `idempotencyKey` with a different `approvalId` returns `409 CONFLICT`.
   - Concurrent submissions with the same `idempotencyKey` hit `P2002` inside the reservation transaction and reject the loser (`409 CONFLICT`).
   - `OUTCOME_UNKNOWN` publications (5xx, 3xx, network timeout, missing `x-restli-id`, or unexpected thrown exception) are never automatically retried.
   - **Crash Recovery (`reconcileStalePublishing`):** Invoked on API startup (`server.ts`) and stale-record replay; atomically transitions dangling `PUBLISHING` records, `STARTED` attempts, and `IdempotencyRecord` rows older than `LINKEDIN_PUBLISH_TIMEOUT_MS + 5000ms` to `OUTCOME_UNKNOWN` with audit event `PUBLICATION_OUTCOME_UNKNOWN` (`reason: "crash_recovery_reconciled"`).
   - **Credential Decryption Errors:** `vault.decrypt()` failures transition `Publication` and `PublicationAttempt` to `FAILED` (`INTERNAL_ERROR`) cleanly rather than leaving rows stuck in `PUBLISHING`.

5. **Credential Expiration & Multi-Tenant Isolation**
   - Expired credentials (`tokenExpiresAt <= now` or non-`ACTIVE` status) roll back the reservation transaction cleanly and durably persist `linkedAccount.status = "REAUTHORIZATION_REQUIRED"` outside the rolled-back transaction before throwing `401 TOKEN_EXPIRED`.
   - Every draft, preview, approval, and publication query scopes strictly by `ownerUserId === req.authSession.userId`. Credentials are never returned in API responses or logs.

## 2. Independent Final Verification Findings (Resolved)

1. **Fixed `TOKEN_EXPIRED` Transaction Rollback Bug:** Moving the `REAUTHORIZATION_REQUIRED` status update outside the rolled-back reservation transaction ensures expired credentials are durably flagged in PostgreSQL without leaving orphaned `IdempotencyRecord` rows.
2. **Fixed Crash Recovery & Exception Paths:** Added `reconcileStalePublishing()`, startup reconciliation in `server.ts`, `vault.decrypt()` failure cleanup, and unexpected-provider-exception handling (`OUTCOME_UNKNOWN`).
3. **Hardened `NODE_ENV=test` Guard & LinkedIn Version Default:** Blocked live HTTP publishing in `NODE_ENV === "test"` even if `LINKEDIN_LIVE_PUBLISH_ENABLED=true`, and updated default `LINKEDIN_API_VERSION` from `202601` to active `202611`.
