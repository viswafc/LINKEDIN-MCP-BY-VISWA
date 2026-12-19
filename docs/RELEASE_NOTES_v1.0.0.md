# LINKEDIN MCP BY VISWA v1.0.0 — Release Notes

**Tagline:** _Your LinkedIn. Your AI. Your control._  
**License:** MIT · **Author:** VISWA AG  
**Live Hosted App:** https://linkedin-mcp-by-viswa-api.onrender.com  
**Public MCP Endpoint:** https://linkedin-mcp-by-viswa-api.onrender.com/mcp

---

## Highlights

- **28 Authenticated MCP Tools:** Complete LinkedIn workflow over Streamable HTTP (`/mcp`) including `create_and_publish_post`, `ingest_media_from_chat`, `get_publishing_policy`, `disable_direct_publishing`, draft versioning, previews, human approvals, and persistent scheduling.
- **Native Chat Image Support:** Supports ChatGPT `_meta["openai/fileParams"]` (`imageFile`), HTTPS image URLs, Base64 payloads, magic-byte validation, automatic WebP-to-PNG conversion via `sharp`, and private S3/Backblaze B2 object storage.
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
