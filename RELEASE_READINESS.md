# Release Readiness Report — LINKEDIN MCP BY VISWA (`v1.0.0` Candidate)

**Updated:** 2026-12-16  
**Branch:** `main` (`8e65e94`)  
**Safety State:** `LINKEDIN_LIVE_PUBLISH_ENABLED=false`; public MCP is live behind OAuth 2.1 + PKCE `S256` + RFC 8707 `resource` enforcement (`https://linkedin-mcp-by-viswa-api.onrender.com/mcp`).

---

## Release Gate Matrix

| Objective                                     | Status                 | Evidence                                                                                                                                                                                          | Remaining action                                                                                                       |
| --------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **1. Consolidated `main` Baseline**           | **PASS**               | PRs `#3`–`#13` merged into `main`; `8e65e94` deployed live on Render                                                                                                                              | None                                                                                                                   |
| **2. Free Cloud Infrastructure Config**       | **PASS**               | Render Free (`linkedin-mcp-by-viswa-api`) + Neon Free PG (`morning-dust-76631887`, 6 migrations applied) + Backblaze B2 (`linkedin-mcp-by-viswa-media`, private, `$0.00` caps) + Resend HTTPS API | None                                                                                                                   |
| **3. Real LinkedIn Image Publishing**         | **PASS (UNIT/MOCKED)** | `createLiveMediaProvider()` (`POST /rest/images?action=initializeUpload` + `PUT uploadUrl`), `createLinkedInPublishingProvider()` (`content.media.id`), `cloudMediaAndStorage.test.ts`            | Single live image post check after owner connects LinkedIn on live host & enables `LINKEDIN_LIVE_PUBLISH_ENABLED=true` |
| **4. Chat-Native Media & Full MCP Toolset**   | **PASS**               | `25` MCP tools verified live via OAuth 2.1 DCR + PKCE `S256` + `tools/list` (`25` tools) + `tools/call` (`get_system_info`) on `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`               | None                                                                                                                   |
| **5. Universal Installation & Onboarding**    | **PASS**               | `INSTALL.md` and `README.md` updated with live URLs (`https://linkedin-mcp-by-viswa-api.onrender.com/mcp`)                                                                                        | None                                                                                                                   |
| **6. Public Cloud Deployment & `v1.0.0` Tag** | **DEPLOYED (PRE-TAG)** | `verify-deployed.mjs` + live acceptance (`auth`, `drafts`, `media`, `schedules`, `tenantIsolation`, `OAuth 2.1`, `MCP 25 tools`) PASS                                                             | Owner connects LinkedIn on hosted UI, approves 1 live image post, and authorizes `v1.0.0` tag                          |

---

## Hosted & Capability Summary

- **Hosted Application URL:** `https://linkedin-mcp-by-viswa-api.onrender.com`
- **Hosted MCP Endpoint:** `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`
- **Verified AI-Client Compatibility:** ChatGPT (OAuth 2.1 + CIMD + DCR), Claude (`claude.ai` HTTPS / Claude Code), Cursor, VS Code, Gemini CLI, generic Streamable HTTP MCP clients.
- **Publishing & Scheduling:** Live personal text publishing verified (Milestone 3.12, `urn:li:share:7538906752449277952`); official LinkedIn Image API (`initializeUpload` + binary `PUT` + `POST /rest/posts` `content.media.id`) implemented and unit/integration verified; persistent PostgreSQL scheduling with execution leases & crash recovery verified.
- **Free-Tier Architecture & Limits:** `$0/mo` via Render Free Web (`750` hrs/mo, 15m idle sleep) + Neon Free PG (`1 GB`, `100` CU-hrs/mo) + Backblaze B2 (`10 GB` storage, `1 GB/day` download, `2,500` Class B & `2,500` Class C tx/day, `$0.00` caps) + Resend (`3,000` emails/mo over HTTPS API; `onboarding@resend.dev` sandbox restricts sends to `viswafc29@gmail.com` until a custom domain is verified).
- **Security Findings:** Asymmetric `RS256` JWKS (`1` active key in Neon) + `pg_advisory_xact_lock`, PKCE `S256`, RFC 8707 `resource`, RFC 7009 `/oauth/revoke`, SSRF-hardened CIMD & chat media ingestion, magic-byte validation, SHA-256 server-enforced human approval.
