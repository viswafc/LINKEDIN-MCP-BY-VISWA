# Phase 3 API & Frontend Reference

## Backend REST Endpoints (`/api/v1`)

All endpoints require an authenticated session cookie; state-changing requests (`POST`, `PATCH`, `DELETE`) also require a valid `x-csrf-token` header.

| Method   | Path                                   | Purpose                                                                |
| -------- | -------------------------------------- | ---------------------------------------------------------------------- |
| `POST`   | `/api/v1/drafts`                       | Create a new draft (`v1`)                                              |
| `GET`    | `/api/v1/drafts`                       | List drafts (`status`, `limit`, `offset`)                              |
| `GET`    | `/api/v1/drafts/:draftId`              | Get a single owned draft                                               |
| `PATCH`  | `/api/v1/drafts/:draftId`              | Edit draft (creates immutable `vN+1`, requires `expectedVersionCount`) |
| `GET`    | `/api/v1/drafts/:draftId/versions`     | List immutable draft versions                                          |
| `POST`   | `/api/v1/drafts/:draftId/restore`      | Restore an earlier version as a new version                            |
| `DELETE` | `/api/v1/drafts/:draftId`              | Delete unpublished draft (or `?archive=true` to archive)               |
| `POST`   | `/api/v1/drafts/:draftId/preview`      | Generate exact preview + validation + account/scope check              |
| `POST`   | `/api/v1/drafts/:draftId/approvals`    | Create time-bounded explicit approval (`confirmExactContent: true`)    |
| `GET`    | `/api/v1/approvals/:approvalId`        | Get approval status                                                    |
| `POST`   | `/api/v1/approvals/:approvalId/revoke` | Revoke a pending approval                                              |
| `POST`   | `/api/v1/publications`                 | Publish an approved draft (`approvalId`, `idempotencyKey`)             |
| `GET`    | `/api/v1/publications`                 | List user's publication history                                        |
| `GET`    | `/api/v1/publications/:publicationId`  | Get publication details & attempt traces                               |

## Frontend UI (`apps/web/src/pages/PublishingPage.tsx`)

- Accessible via the **"Drafts & Publishing"** navigation tab when signed in.
- Provides draft list + archive, post editor with `3000`-character counter, exact unpublished preview panel, explicit approval confirmation modal, and publication history list.
