# Installation & Onboarding Guide — LINKEDIN MCP BY VISWA

> **Connect once. Manage through any compatible AI.**

This project supports **zero-local-install hosted MCP connections** (once deployed to your public HTTPS endpoint) as well as **self-hosting** via Docker or Node.js.

---

## Option 1 — Connect from Any Compatible AI Client (No Local Node/Postgres Needed)

Live Hosted Server: `https://linkedin-mcp-by-viswa-api.onrender.com`

1. **MCP Endpoint:** `https://linkedin-mcp-by-viswa-api.onrender.com/mcp` (Streamable HTTP + OAuth 2.1 + PKCE `S256` + RFC 9728 / RFC 8414 + DCR + CIMD).
2. **First-Time Onboarding:**
   - Add `https://linkedin-mcp-by-viswa-api.onrender.com/mcp` in your AI client.
   - Sign in with **Continue with Google** (when `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are configured) or email/password, and complete OAuth consent in your browser.
   - Connect your LinkedIn account once on `https://linkedin-mcp-by-viswa-api.onrender.com/account` (or ask your AI to run `get_linkedin_connect_url`).
   - _(Optional)_ To allow one-step publishing from chat without visiting the web UI for every post, switch **AI Publishing Mode** to **Direct Publishing Mode** on `/account` (defaults to **Review Mode**, and AI clients can inspect or revoke via `get_publishing_policy` / `disable_direct_publishing`).
   - Return to your AI chat to create drafts, attach up to `20` images or PDF documents (`create_and_publish_post` / `ingest_media_from_chat` with ChatGPT `openai/fileParams` `imageFile`/`imageFiles`, WebP->PNG & PDF->PNG conversion, HTTPS URL, or Base64), preview, schedule, and publish.

### Client-Specific Setup

- **ChatGPT (Custom MCP Connector):** Add `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`. Supports OAuth 2.1 with CIMD (`client_id_metadata_document_supported: true`) and DCR fallback (`/oauth/register`). **Note:** If you connected before the latest release and ChatGPT still shows an older schema, click **Refresh** (or delete and re-add the connector) in **Settings -> Apps & Connectors** so ChatGPT loads `create_and_publish_post` + `imageFile` / `imageFiles` (`_meta["openai/fileParams"]`).
- **Claude (`claude.ai` Custom Connector / Claude Desktop / Claude Code):**
  - Web custom connector: `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`
  - Claude Code: `claude mcp add --transport http linkedin-mcp https://linkedin-mcp-by-viswa-api.onrender.com/mcp`
- **Cursor (`.cursor/mcp.json`):**
  ```json
  {
    "mcpServers": {
      "linkedin-mcp-by-viswa": {
        "url": "https://linkedin-mcp-by-viswa-api.onrender.com/mcp"
      }
    }
  }
  ```
- **VS Code (`.vscode/mcp.json`):**
  ```json
  {
    "servers": {
      "linkedin-mcp-by-viswa": {
        "type": "http",
        "url": "https://linkedin-mcp-by-viswa-api.onrender.com/mcp"
      }
    }
  }
  ```
- **Gemini CLI (`~/.gemini/settings.json`):**
  ```json
  {
    "mcpServers": {
      "linkedin-mcp-by-viswa": {
        "httpUrl": "http://127.0.0.1:3000/mcp"
      }
    }
  }
  ```

### One-Prompt AI Agent Setup

Paste this prompt into an MCP-capable coding assistant (Cursor, Claude Code, Codex, Gemini CLI) if you want it to configure your client:

> Connect to the `linkedin-mcp-by-viswa` Streamable HTTP MCP server at `<YOUR_MCP_URL>/mcp`. Use OAuth 2.1 (`/.well-known/oauth-protected-resource/mcp`) for authentication. After connecting, call `get_linkedin_connect_url` if LinkedIn is not connected yet, and always ask me for explicit human approval before publishing.

---

## Option 2 — Free / Zero-Subscription Cloud Self-Hosting

1. **Primary Architecture (`$0/mo`):** **Oracle Cloud Always Free** (Ampere A1 2 OCPU / 12 GB RAM, `docker-compose.yml` + `docker-compose.prod.yml` + Caddy/Nginx TLS) + **Neon Free PostgreSQL** (`1 GB`) + **Cloudflare R2 Free** (`10 GB`, zero egress) + **Resend Free** (`3,000` emails/mo).
2. **Fallback Architecture (`$0/mo`):** **Render Free Web** (`render.yaml`, sleeps after 15m idle) + **Neon Free PostgreSQL** + **Cloudflare R2** + **Resend**.

See [PRODUCTION_DEPLOYMENT_PLAN.md](PRODUCTION_DEPLOYMENT_PLAN.md) for the full deployment sequence.

---

## Option 3 — Local Development Setup

```bash
git clone https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git
cd LINKEDIN-MCP-BY-VISWA
npm ci
npm run setup
npm run doctor
npx prisma migrate deploy
npm run dev
```

Open `http://127.0.0.1:5173` (Web) and `http://127.0.0.1:3000/mcp` (Local MCP).
