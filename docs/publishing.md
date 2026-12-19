# Publishing, Media & Scheduling

## Publishing Authorization Modes

Each connected LinkedIn account has an explicit, server-enforced `publishingMode` stored in PostgreSQL:

| Mode                                  | Behavior                                                                                                                                                                                                                                           |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Review Mode** (`REVIEW`, default)   | AI can create drafts, attach media, generate previews, and request approval (`request_publication_approval`), which requires explicit human approval before `publish_post` executes.                                                               |
| **Direct Publishing Mode** (`DIRECT`) | User explicitly enables direct publishing in `/account`. Authorized AI calls (`create_and_publish_post`) create an internal auditable approval intent and publish immediately. Revocable anytime in `/account` or via `disable_direct_publishing`. |
| **Draft-Only Mode** (`DRAFT_ONLY`)    | AI can create/edit drafts, ingest media, and preview posts, but all publication attempts are rejected.                                                                                                                                             |

## Caption Integrity & LinkedIn Limits

- Captions are **never silently truncated**.
- LinkedIn commentary limits (max `3,000` characters) are validated before submission; oversized content is rejected with a clear validation error.
- LinkedIn "Little Text" formatting characters (such as parentheses and brackets) are escaped safely where required without altering URLs, hashtags, Unicode characters, or line breaks.
- Publication receipts record the exact submitted `contentHash`, character count, LinkedIn post URN/URL, and distinguish API submission (`API_ACCEPTED_UNVERIFIED` / HTTP `201`) from independent live post verification.

## Media Ingestion & Multi-Image Publishing

- **Supported Inputs:** Direct chat file references (`_meta["openai/fileParams"]` `imageFile` and `imageFiles`), HTTPS image/PDF URLs, Base64 payloads, and multipart web uploads.
- **Format Normalization:** PNG, JPEG, and WebP images are validated by magic bytes and dimensions; WebP images are converted to PNG, and PDFs (including multi-page PDFs) are converted page-by-page into ordered PNG images.
- **Multi-Image Limit:** Up to **20 ordered images** per post (`multiImage.live.test.ts` verifies 10-image ordering, reordering, removal, and partial-failure rollback; live 5-image Google Drive + PDF-to-image publication verified on 2026-12-19; 20-image ceiling enforced in schema and service validation).
- **Fail-Closed Media Rule:** If an image was requested and fails validation or upload, the server **never** silently downgrades to a text-only post.

## Durable Scheduling

- Schedules store UTC timestamps alongside the user's IANA timezone and require an approval bound to the exact draft version, account, visibility, and scheduled time.
- Editing a draft or disconnecting a LinkedIn account automatically revokes/cancels affected `SCHEDULED` jobs.
- The background worker uses atomic PostgreSQL `SCHEDULED -> PROCESSING` lease claiming (`leaseExpiresAt`) to prevent duplicate execution across concurrent workers and recover from crashes.
