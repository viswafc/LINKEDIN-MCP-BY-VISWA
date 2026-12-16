# Publishing Architecture & Database Schema

## 1. Publishing Flow Architecture

```mermaid
sequenceDiagram
    actor User
    participant Web as React PublishingPage
    participant API as Express Publishing API
    participant DB as PostgreSQL (Prisma 7)
    participant Vault as AES-256-GCM Vault
    participant LI as LinkedIn /rest/posts

    User->>Web: Create/Edit Draft
    Web->>API: POST/PATCH /api/v1/drafts
    API->>DB: Insert immutable PostDraftVersion + SHA-256 hash
    User->>Web: Request Exact Preview
    Web->>API: POST /api/v1/drafts/:id/preview
    API-->>Web: Exact text, char count, account & scope check
    User->>Web: Approve Exact Content (Modal)
    Web->>API: POST /api/v1/drafts/:id/approvals
    API->>DB: Insert PENDING PublicationApproval (TTL)
    User->>Web: Confirm Publish
    Web->>API: POST /api/v1/publications (idempotencyKey)
    API->>DB: Atomic IdempotencyRecord + consume Approval
    API->>Vault: Decrypt LinkedIn access token (server-side only)
    API->>LI: POST /rest/posts
    LI-->>API: 201 Created + x-restli-id (or error/timeout)
    API->>DB: Persist Publication + PublicationAttempt
    API-->>Web: Sanitized PublicationSummaryDto (never tokens)
```

## 2. Publication State Machine

```mermaid
stateDiagram-v2
    [*] --> PUBLISHING: Claimed Idempotency + Consumed Approval
    PUBLISHING --> PUBLISHED: Provider 201 + x-restli-id
    PUBLISHING --> FAILED: Provider 400 / 401 / 403 / 429
    PUBLISHING --> OUTCOME_UNKNOWN: Provider 5xx / Timeout / Missing Header
    FAILED --> [*]
    OUTCOME_UNKNOWN --> [*]
    PUBLISHED --> [*]
```

## 3. Database Migration

- **Migration:** `prisma/migrations/20261216060000_phase3_publishing_engine/migration.sql`
- **Models Added:** `PostDraft`, `PostDraftVersion`, `PublicationApproval`, `Publication`, `PublicationAttempt`, `IdempotencyRecord`
- **Enums Added:** `DraftStatus`, `PostVisibility`, `ApprovalStatus`, `PublicationStatus`, `AttemptStatus`
- **Privilege Separation:** `linkedin_mcp_migrator` owns schema migrations; `linkedin_mcp_app` has `SELECT, INSERT, UPDATE, DELETE` runtime privileges.
