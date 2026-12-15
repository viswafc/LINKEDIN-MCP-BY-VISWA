# 13 — Persistent Scheduling & Reliability Design

**Verification Date:** 2026-12-15  
**Scope:** Phase 6 (Post-MVP)

---

## 1. Queue Engine Evaluation: `pg-boss` vs. Alternatives

| Option                                  | Pros                                                                                                                                                             | Cons                                                                                                          | Verdict                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| **`pg-boss` (PostgreSQL)**              | Zero extra infrastructure (uses existing Postgres); transactional job enqueueing alongside `scheduled_posts`; built-in retries, backoff, and dead-letter queues. | Polling interval (~1–2s default) means ±5–15s scheduling precision; requires an always-on worker process.     | **RECOMMENDED**              |
| **BullMQ (Redis)**                      | Sub-second precision, rich dashboard.                                                                                                                            | Requires managed Redis ($0 free tiers are scarce/ephemeral); splits transactional state across two databases. | Rejected for cost/complexity |
| **External Cron / Serverless Triggers** | Zero idle compute.                                                                                                                                               | Cold starts, harder transactional cancellation/rescheduling, vendor lock-in.                                  | Rejected                     |

---

## 2. Publishing State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> AWAITING_APPROVAL: request_publication_approval
    AWAITING_APPROVAL --> APPROVED: Human clicks Approve
    AWAITING_APPROVAL --> DRAFT: Draft edited (invalidated)
    APPROVED --> SCHEDULED: schedule_post
    APPROVED --> PROCESSING: publish_post
    SCHEDULED --> PROCESSING: Worker claims at scheduled_at_utc
    SCHEDULED --> CANCELLED: cancel_scheduled_post / disconnect
    PROCESSING --> PUBLISHED: LinkedIn HTTP 201
    PROCESSING --> FAILED: Deterministic 4xx (400/403/422)
    PROCESSING --> OUTCOME_UNKNOWN: Network timeout / 5xx after send
    PROCESSING --> REAUTHORIZATION_REQUIRED: LinkedIn 401 / token expired
```

---

## 3. Reliability, Timezones & Edge Cases

- **Timezone & DST Handling:** User inputs local time + IANA timezone (e.g., `Asia/Kolkata`, `America/New_York`). Server converts to `scheduled_at_utc` (`timestamptz`) using `Intl` / `luxon` at scheduling time, storing both `scheduled_at_utc` and `user_timezone`.
- **60-Day Token Expiration Before Execution:** If `encrypted_credentials.expires_at <= scheduled_at_utc`, `schedule_post` warns the user immediately. At execution time, if the token is expired or revoked (`401`), the worker transitions the job to `REAUTHORIZATION_REQUIRED` without retrying.
- **Ambiguous Provider Outcomes (`OUTCOME_UNKNOWN`):** If `POST /rest/posts` times out or drops connection after the request was dispatched, the worker **MUST NOT blindly retry** (risk of duplicate LinkedIn post). It records `OUTCOME_UNKNOWN` and alerts the user to verify on LinkedIn.
- **Transient Retries:** Only pre-dispatch errors or explicit `429` / `503` responses (where LinkedIn confirms non-creation) use exponential backoff (e.g., 30s, 2m, 10m) before moving to dead-letter / `FAILED`.
- **Infrastructure Reality:** Reliable scheduled execution requires an **always-on worker**. Free-tier web services that sleep after 15 minutes (e.g., Render Free) will miss or delay scheduled jobs until woken by HTTP traffic.
