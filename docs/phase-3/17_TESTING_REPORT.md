# Phase 3 Testing & Coverage Report

**Verification Date:** 2026-12-16  
**Database:** Native PostgreSQL 19.0 (`linkedin_mcp_test` migrated to `20261216060000_phase3_publishing_engine`)

## 1. Command Results

| Check                   | Result | Details                                                               |
| ----------------------- | ------ | --------------------------------------------------------------------- |
| `npm run format:check`  | PASS   | Prettier clean across all files                                       |
| `npm run lint`          | PASS   | ESLint 0 errors, 0 warnings                                           |
| `npm run typecheck`     | PASS   | `@linkedin-mcp/shared`, `@linkedin-mcp/api`, `@linkedin-mcp/web`      |
| `npm run test`          | PASS   | **18 test files, 75 tests passed (0 skipped, 0 failed)**              |
| `npm run test:coverage` | PASS   | Enforces `statements >= 90%`, `branches >= 85%` in `vitest.config.ts` |
| `npm run build`         | PASS   | Production TypeScript + Vite bundle build                             |
| `npm audit`             | PASS   | **0 vulnerabilities**                                                 |

## 2. Coverage Summary (`npm run test:coverage`)

| Metric     | Result     | Enforced Threshold | Status |
| ---------- | ---------- | ------------------ | ------ |
| Statements | **96.63%** | >= 90%             | PASS   |
| Branches   | **85.39%** | >= 85%             | PASS   |
| Functions  | **97.45%** | —                  | PASS   |
| Lines      | **97.31%** | —                  | PASS   |

## 3. Acceptance Evidence by Security & Reliability Topic

- **Duplicate Prevention & Concurrency (`publishing.live.test.ts`):** Verified concurrent `Promise.all` requests with both identical and distinct `idempotencyKey`s for the same approval invoke the provider **at most once**, rejecting concurrent duplicates with `409`.
- **Approval Expiration & Revocation (`publishing.live.test.ts`):** Verified expired approvals return `EXPIRED` on lookup, reject publishing with `409`, and auto-revoke on draft edit/restore.
- **Credential Expiration & Scope Loss (`publishing.live.test.ts`):** Verified expired `tokenExpiresAt` rejects `createApproval` (`409`) and `publishApprovedDraft` (`401 TOKEN_EXPIRED`), persisting `REAUTHORIZATION_REQUIRED` durably; verified missing `w_member_social` rejects with `INSUFFICIENT_SCOPE`.
- **Crash Recovery & Uncertain Provider Outcomes (`publishing.live.test.ts`, `publishingCore.test.ts`):** Verified `reconcileStalePublishing()` transitions dangling `PUBLISHING`/`STARTED` rows to `OUTCOME_UNKNOWN` without re-publishing, unexpected provider exceptions become `OUTCOME_UNKNOWN`, and `vault.decrypt` failures transition cleanly to `FAILED`.
- **Test & CI Live-Publish Isolation (`publishing.service.ts`, `publishing.live.test.ts`):** Verified `isLiveHttpProvider` is rejected with `403 CAPABILITY_UNAVAILABLE` when `!LINKEDIN_LIVE_PUBLISH_ENABLED || NODE_ENV === "test"`.
- **Frontend UI & API Client (`PublishingPage.test.tsx`, `publishingApi.test.ts`, `AuthAndAccount.test.tsx`):** Verified draft CRUD/selection, `window.confirm` discard guard, exact preview, modal cancel/confirm, approval revocation, `PUBLISHED`/`FAILED`/`OUTCOME_UNKNOWN` states, and API error banners.
