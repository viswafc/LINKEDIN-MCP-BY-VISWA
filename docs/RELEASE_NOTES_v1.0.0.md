# LINKEDIN MCP BY VISWA v1.0.0 — Release Notes

**Tagline:** _Your LinkedIn. Your AI. Your control._  
**License:** MIT · **Author:** VISWA AG  
**Live Hosted App:** https://linkedin-mcp-by-viswa-api.onrender.com  
**Public MCP Endpoint:** https://linkedin-mcp-by-viswa-api.onrender.com/mcp

---

## Highlights

- **Google Sign-In (OIDC):** Added `"Continue with Google"` (`openid email profile` scopes only, PKCE `S256`, nonce & JWKS verification, explicit account linking, no Google Drive access) so public users can onboard without Resend email delivery.
- **Stitch Production Interface:** Editorial Crimson & Charcoal design system (`Outfit`, `Geist`, `Geist Mono`, dark mode `#0B1322`, tactile 3D pill CTAs, owner logo, 3D architecture/security visuals, and scroll-spy active navigation indicator) across landing, auth, and publishing surfaces.
- **28 Authenticated MCP Tools:** Complete LinkedIn workflow over Streamable HTTP (`/mcp`) including `create_and_publish_post`, `ingest_media_from_chat`, `attach_media_to_draft` (replace, append, reorder, remove), `get_publishing_policy`, `disable_direct_publishing`, draft versioning, previews, human approvals, and persistent scheduling.
- **Multi-Image LinkedIn Publishing (Up to 20 Images):** Official LinkedIn Posts `MultiImage` API (`content.multiImage.images`) supporting 2–20 ordered images per post (with optional `altText`) alongside single-image (`content.media.id`) and text-only posts, immutable `PublicationMediaSnapshot` history, and partial-failure rollback. **Live Acceptance (2026-12-19 14:22 IST):** Verified live with 1 public LinkedIn post containing 5 certificate images (from Google Drive + PDF-to-image conversion) and a 1,070-character caption via direct publishing (`HTTP 201`, `API_ACCEPTED_UNVERIFIED`; 20-image max is verified by automated tests).
- **Native Chat Multi-File & PDF Support:** Supports ChatGPT `_meta["openai/fileParams"]` (`imageFile` and `imageFiles`), batch `mediaItems`/`items`, HTTPS image URLs, Base64 payloads, WebP-to-PNG conversion via `sharp`, and Apache-2.0/MIT PDF-to-PNG page conversion via `pdfjs-dist` + `@napi-rs/canvas` (up to 20 pages, 25 MB max).
- **Dashboard Multi-Image Editor:** Multi-file selection, drag-and-drop uploads, per-file progress, thumbnail previews, accessible Move Up / Move Down / Remove / Replace controls, and per-image alt-text editing.
- **Configurable Publishing Modes:** New accounts default to **Review Mode** (per-post approval). Account owners can explicitly enable **Direct Publishing Mode** or **Draft-Only Mode** from `/account`—AI clients can inspect or revoke direct mode, never enable it.
- **LinkedIn Little Text Integrity:** Escapes reserved LinkedIn Little Text delimiters in outgoing `commentary` payloads so multiline captions with URLs, parentheses, underscores, Unicode, and hashtags are preserved without silent truncation.
- **Production OAuth 2.1 Security:** RS256 asymmetric JWT signing with `/.well-known/jwks.json`, PKCE `S256`, RFC 8707 `resource` audience binding, RFC 7591 DCR, CIMD, AES-256-GCM encrypted LinkedIn credentials, Argon2id user passwords, CSRF protection, and full account deletion.

## Verified Integrations

- **ChatGPT:** Live verified via Custom MCP Connector (`OAuth 2.1 + PKCE + CIMD`, `openai/fileParams`). _Note: Direct custom remote MCP connectors in ChatGPT require an eligible workspace/Developer Mode tier._
- **Claude, Cursor, VS Code, Gemini CLI:** Configured and supported via Streamable HTTP + OAuth 2.1 (see [INSTALL.md](../INSTALL.md)).

## Known Limitations

- The hosted community instance runs on free-tier infrastructure (15-minute idle sleep on Render Free, per-user draft/media/schedule quotas).
- Resend `onboarding@resend.dev` sandbox delivery restricts verification emails to the operator's verified address until a custom domain is configured.
- Standard `w_member_social` LinkedIn scopes do not grant feed read-back (`r_member_social`), so publication receipts report `API_ACCEPTED_UNVERIFIED` after HTTP `201 Created`.
