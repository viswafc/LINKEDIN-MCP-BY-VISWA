# Security & Human Approval Gateway

## Core Security Controls

1. **Default-Off Live Publishing Guard (`LINKEDIN_LIVE_PUBLISH_ENABLED`)**
   - Defaults to `"false"` across `.env.example`, `env.ts`, and test configs.
   - `PublishingService` rejects any live `LinkedInPublishingProvider` (`isLiveHttpProvider: true`) call with HTTP `403 CAPABILITY_UNAVAILABLE` unless explicitly enabled.

2. **Immutable Content Hashing (`canonicalIntent.ts`)**
   - Normalizes line endings (`\r\n` -> `\n`) and computes SHA-256 over canonical JSON `{ operation: "PUBLISH_PERSONAL_TEXT_POST", text, visibility }`.
   - `PublicationApproval` stores `approvedContentHash`; `PublishingService` verifies the hash matches the draft version before publishing.

3. **Approval Lifecycle & Auto-Revocation**
   - Approvals require `confirmExactContent: true` and expire after `PUBLICATION_APPROVAL_TTL_SECONDS` (default `300s`).
   - Editing or restoring a draft automatically revokes any `PENDING` approvals for that draft.
   - Consuming an approval is atomic (`updateMany` where `status = "PENDING"` and `expiresAt > now`).

4. **Idempotency & Duplicate Prevention**
   - `(ownerUserId, idempotencyKey)` is unique in `idempotency_records`.
   - Replaying the same `idempotencyKey` with the same `approvalId` returns the existing `Publication` without calling LinkedIn again.
   - Reusing the same `idempotencyKey` with a different `approvalId` returns `409 CONFLICT`.
   - `OUTCOME_UNKNOWN` publications are never automatically retried.

5. **Multi-Tenant Isolation & Secret Redaction**
   - Every draft, preview, approval, and publication query scopes by `ownerUserId === req.authSession.userId`.
   - Credentials are decrypted only inside `PublishingService` immediately before the provider call and are never returned in API responses or audit logs.
