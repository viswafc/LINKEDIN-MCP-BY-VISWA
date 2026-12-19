<p align="center">
  <img src="docs/assets/logo.png" alt="LINKEDIN MCP BY VISWA logo" width="88" height="88" />
</p>

<h1 align="center">LINKEDIN MCP BY VISWA</h1>

<p align="center">
  <strong>Connect once. Manage through any compatible AI.</strong>
</p>

<p align="center">
  <a href="https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA/actions/workflows/ci.yml"><img src="https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA/releases/tag/v1.0.0"><img src="https://img.shields.io/github/v/release/viswafc/LINKEDIN-MCP-BY-VISWA" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT" /></a>
</p>

An independent, open-source, self-hostable **Model Context Protocol (MCP)** platform for authorized LinkedIn drafting, media preparation, scheduling, and publishing directly from compatible AI assistants—without exposing LinkedIn passwords or OAuth tokens to any AI client and without requiring a paid AI model API.

- **Live Web App:** https://linkedin-mcp-by-viswa-api.onrender.com
- **Live MCP Endpoint:** `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`
- **Release:** [`v1.0.0`](docs/RELEASE_NOTES_v1.0.0.md) · **Author:** VISWA AG · **License:** [MIT](LICENSE)

> **Independence Notice:** This project is not affiliated with, endorsed by, or sponsored by LinkedIn, Microsoft, OpenAI, Anthropic, or Google.

---

## Implemented Capabilities

- **28 Scoped MCP Tools** over Streamable HTTP (`/mcp`) with OAuth 2.1 + PKCE `S256`, asymmetric `RS256`/`ES256` JWKS signing, RFC 9728 / RFC 8414 discovery, CIMD, and Dynamic Client Registration (`POST /oauth/register`). See [docs/mcp-tools.md](docs/mcp-tools.md).
- **Three-Layer Identity Isolation:**
  - **Application Login:** Google Sign-In OIDC (`openid email profile` only, PKCE `S256`, JWKS verification, anti-takeover auto-link guard) and Argon2id email/password sessions with CSRF protection.
  - **LinkedIn OAuth:** Encrypted at rest with AES-256-GCM + per-record AAD (`userId|accountId|keyVersion`); tokens are never returned to AI clients.
  - **AI-Client OAuth 2.1:** Scoped, revocable bearer grants bound to `MCP_RESOURCE_URL`.
- **Publishing Authorization Modes:** Server-enforced `REVIEW` (default human-in-the-loop approval), `DIRECT` (explicitly user-authorized one-step publishing via `create_and_publish_post`), and `DRAFT_ONLY`.
- **Media Pipeline & Multi-Image Publishing:** Supports chat file transfers (`_meta["openai/fileParams"]` `imageFile`/`imageFiles`), HTTPS URLs, Base64 payloads, and web uploads; converts WebP and multi-page PDFs to ordered PNGs; supports **up to 20 ordered images** per post (fail-closed if requested media fails).
- **Caption Integrity:** Rejects content exceeding LinkedIn's `3,000`-character commentary limit, never silently truncates, escapes LinkedIn Little Text formatting safely, and records content hashes on publication receipts.
- **Durable Scheduling:** PostgreSQL-backed scheduled posts with UTC/IANA timezone handling, atomic lease claiming (`SCHEDULED -> PROCESSING`), and automatic cancellation on draft edits or account disconnect.

### Verification Distinction

- **Automated / Mocked Verification:** All 28 MCP tools, OAuth 2.1 PKCE/JWKS flows, Google OIDC token validation, 10-image + PDF conversion (`multiImage.live.test.ts`), 20-image schema/service bounds, scheduling concurrency, and Playwright browser flows are verified in automated Vitest and Playwright tests.
- **Live Verification:** Live LinkedIn OAuth (`openid`, `profile`, `email`, `w_member_social`), live text publishing, live 5-image Google Drive + PDF-to-image publishing (HTTP `201` `API_ACCEPTED_UNVERIFIED`), live Google Sign-In OAuth callback, and live ChatGPT Custom MCP Connector publishing have been verified against the hosted Render + Neon deployment. Provider API acceptance (`201`) indicates LinkedIn accepted the submission and is distinct from independent feed scraping.

---

## Architecture

```mermaid
flowchart LR
    AI[Compatible AI Clients<br/>ChatGPT · Claude · Cursor · VS Code · Gemini CLI] -->|Streamable HTTP /mcp + OAuth 2.1| API[Express 5 API & MCP Server<br/>apps/api]
    Web[React 19 Control Plane<br/>apps/web] -->|Session Cookie + CSRF| API
    API -->|Prisma ORM| PG[(PostgreSQL 16+)]
    API -->|S3 API / Local| S3[(Object Storage)]
    API -->|OIDC / Posts & Images APIs| LI[LinkedIn OAuth & API]
    API -->|OIDC| GOOG[Google Sign-In]
```

---

## Quick Start (Hosted Service)

1. Open your compatible AI client and add the remote MCP endpoint:
   ```text
   https://linkedin-mcp-by-viswa-api.onrender.com/mcp
   ```
2. Sign in via **Continue with Google** (or email/password) and approve OAuth consent in your browser.
3. Connect your LinkedIn account once at https://linkedin-mcp-by-viswa-api.onrender.com/account (or ask your AI to call `get_linkedin_connect_url`).
4. Optional: switch **AI Publishing Mode** to **Direct Publishing Mode** on `/account` if you want one-step publishing from chat (defaults to **Review Mode**).

For client-specific snippets, see [INSTALL.md](INSTALL.md), [docs/integrations.md](docs/integrations.md), and [docs/examples/](docs/examples/).

---

## AI Client Compatibility

| Client                                  | Connection Method                                              | Status                                                                  |
| --------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **ChatGPT** (Custom MCP Connector)      | Streamable HTTP + OAuth 2.1 (CIMD / DCR) + `openai/fileParams` | **Verified Live** (subject to ChatGPT workspace/connector availability) |
| **Claude** (`claude.ai`, Desktop, Code) | Streamable HTTP + OAuth 2.1                                    | **Supported / Protocol Verified**                                       |
| **Cursor**                              | Streamable HTTP + Bearer / OAuth 2.1                           | **Supported / Protocol Verified**                                       |
| **VS Code** (Copilot MCP)               | Streamable HTTP + OAuth 2.1 (RFC 9728)                         | **Supported / Protocol Verified**                                       |
| **Gemini CLI**                          | Streamable HTTP + OAuth                                        | **Supported / Protocol Verified**                                       |
| **REST / OpenAPI Agents**               | `/api/v1/openapi.json`                                         | **Supported**                                                           |

Not every AI client or consumer tier supports remote Streamable HTTP MCP with OAuth 2.1; refer to [docs/integrations.md](docs/integrations.md) for current platform requirements.

---

## Self-Hosting & Local Development

**Prerequisites:** Node.js `>= 22.0.0`, npm `>= 10.0.0`, and PostgreSQL `16+` (or Docker).

```bash
git clone https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git
cd LINKEDIN-MCP-BY-VISWA
npm ci
npm run setup
npx prisma generate
npx prisma migrate deploy
npm run doctor
npm run dev
```

- **Web Control Plane:** `http://127.0.0.1:5173`
- **API & Local MCP:** `http://127.0.0.1:3000/mcp`
- **Production Docker / Cloud Guide:** [docs/deployment.md](docs/deployment.md)

---

## Documentation

| Document                                           | Topic                                                |
| -------------------------------------------------- | ---------------------------------------------------- |
| [INSTALL.md](INSTALL.md)                           | User onboarding & client setup                       |
| [docs/architecture.md](docs/architecture.md)       | Monorepo topology & design decisions                 |
| [docs/authentication.md](docs/authentication.md)   | Google Sign-In, LinkedIn OAuth, & MCP OAuth 2.1      |
| [docs/mcp-tools.md](docs/mcp-tools.md)             | All 28 MCP tools & REST endpoints                    |
| [docs/integrations.md](docs/integrations.md)       | AI client compatibility & setup                      |
| [docs/publishing.md](docs/publishing.md)           | Approval modes, media pipeline, & scheduling         |
| [docs/deployment.md](docs/deployment.md)           | Docker, Render/Neon hosting, backups, & key rotation |
| [docs/security.md](docs/security.md)               | Threat controls, vault AAD, & fail-closed checks     |
| [docs/development.md](docs/development.md)         | Local workflow, scripts, & test commands             |
| [docs/troubleshooting.md](docs/troubleshooting.md) | Common setup & OAuth diagnostics                     |
| [CHANGELOG.md](CHANGELOG.md)                       | Version history                                      |
| [CONTRIBUTING.md](CONTRIBUTING.md)                 | Contribution guidelines                              |
| [SECURITY.md](SECURITY.md)                         | Vulnerability reporting policy                       |

---

## Security & Privacy

- LinkedIn tokens are encrypted with **AES-256-GCM** and never shared with AI clients.
- All user data is strictly isolated per `ownerUserId`; cross-tenant access fails closed.
- Users can revoke AI client OAuth grants, disconnect LinkedIn (which cancels pending schedules), or permanently delete their account at any time.
- See [docs/security.md](docs/security.md) and [SECURITY.md](SECURITY.md).

## License & Attribution

Licensed under the [MIT License](LICENSE). Maintained by **VISWA AG**.
