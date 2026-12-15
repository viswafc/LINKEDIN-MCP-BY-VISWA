# 12 — Human Approval Workflow Design

**Verification Date:** 2026-12-15

---

## 1. Core Security Invariant

**The AI assistant cannot authorize publication.** Passing `approved=true` from an MCP client has zero effect. Every external LinkedIn write (`publish_post`, `schedule_post`, `delete_post`) requires a server-verified `approval_id` created and confirmed out-of-band by the authenticated human owner.

---

## 2. Approval Binding & Invalidation Rules

An `approvals` record is cryptographically and relationally bound to:

1. `user_id` (authenticated owner)
2. `linked_account_id` (exact destination LinkedIn profile)
3. `draft_id` and `draft_version_id` (immutable version snapshot)
4. `content_hash` (SHA-256 of `body_text + link_url + sorted(media_asset_ids)`)
5. `operation_type` (`PUBLISH_NOW`, `SCHEDULE`, `DELETE`)
6. `scheduled_at` + `user_timezone` (when `operation_type = 'SCHEDULE'`)
7. `expires_at` (e.g., 24 hours for `PUBLISH_NOW`; until `scheduled_at + 15m` for `SCHEDULE`)

### Invalidation Rules

- **Draft Edit:** Updating a draft creates a new `draft_versions` row and immediately sets all `PENDING` or `APPROVED` approvals for older versions of that draft to `INVALIDATED`.
- **Reschedule:** Changing `scheduled_at` invalidates the previous schedule approval and requires fresh human confirmation.
- **Single-Use:** Executing `publish_post` atomically transitions the approval from `APPROVED` -> `CONSUMED`.
- **Revocation / Disconnection:** Users can reject or revoke any approval from the web UI or via `cancel_scheduled_post`.

---

## 3. Client-Native vs. Server-Controlled Approval

| Mechanism                                                                  | Role                                                                                                                                                               | Limitation                                                                                                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MCP Client Native Tool Confirmation** (Claude, Cursor, VS Code, ChatGPT) | First layer UX prompt before calling `publish_post`.                                                                                                               | Controlled by the client, not our server; cannot verify exact `draft_version_id` or prevent prompt-injected arguments if user clicks "Allow".                 |
| **Application-Controlled Approval Page** (`/approve/:approvalId`)          | **Authoritative security gate.** Requires authenticated web session, displays exact rendered text, target LinkedIn account, and schedule, and records human click. | Requires user to click a link (supported via MCP URL Elicitation where available, or returned in tool `content` + `structuredContent` as universal fallback). |
