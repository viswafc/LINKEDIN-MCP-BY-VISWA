# 14 — Media Transfer & Handling Design

**Verification Date:** 2026-12-15  
**Scope:** Phase 6 (Post-MVP)

---

## 1. Cross-Client Media Transfer Reality

While MCP supports `ImageContent` and `AudioContent` via base64-encoded JSON-RPC payloads, **most AI chat clients (Claude, ChatGPT, Cursor, VS Code) do not reliably forward user-attached local files or large videos/PDFs directly as base64 arguments to arbitrary MCP tools**, and JSON-RPC base64 bloats payloads by ~33% (hitting memory/request size limits).

### Recommended Hybrid Strategy

1. **Universal Fallback (Primary):** `upload_media` MCP tool returns a **short-lived, single-use pre-signed upload URL** (to Cloudflare R2 or our minimal web upload page `/upload/:assetId`). The user uploads the image/PDF/video directly from their browser or local CLI.
2. **Optional Base64 Fast-Path:** For small images (`<= 2 MB`) when an MCP client supports passing image bytes, accept base64 in `upload_media` and store into the same `media_assets` pipeline.

---

## 2. Security & Validation Controls

- **File Type Validation:** Inspect **magic bytes** (file headers), not just filename extensions.
  - Images: JPEG, PNG, GIF (subject to LinkedIn Images API limits).
  - Documents: PDF, PPTX, DOCX (LinkedIn Documents API).
  - Videos: MP4 (LinkedIn Videos API).
- **Size Limits:** Enforce strict server-side upload caps (e.g., 10 MB images, 100 MB documents, 200 MB videos—aligned with LinkedIn API limits to be verified in Phase 6).
- **Malware & Serving:** Store in private object storage (Cloudflare R2) with randomized UUID keys; never serve raw user uploads inline on the app domain; optionally integrate ClamAV/scanner in production.
- **Retention:** Delete temporary staged files from R2 after LinkedIn upload completes or after 7 days TTL.

---

## 3. LinkedIn Media Upload Lifecycle

1. **Initialize:** `POST https://api.linkedin.com/rest/images?action=initializeUpload` (or `/rest/videos`, `/rest/documents`) with `owner: urn:li:person:...`.
2. **Binary Upload:** Server streams file from R2 to LinkedIn's pre-authenticated `uploadUrl` via `PUT` (chunked upload + `finalizeUpload` for videos).
3. **Publish:** Reference returned `urn:li:image:...` / `urn:li:video:...` / `urn:li:document:...` inside `POST https://api.linkedin.com/rest/posts`.
