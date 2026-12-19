# AI Client Integrations

LINKEDIN MCP BY VISWA exposes a standard **Streamable HTTP** MCP endpoint (`/mcp`) authenticated with OAuth 2.1 + PKCE `S256`.

## Compatibility Status

| Client                                                | Transport / Auth                                                        | Status                            | Notes                                                                                                                                                    |
| ----------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ChatGPT** (Custom MCP Connector)                    | Streamable HTTP + OAuth 2.1 (CIMD / DCR) + `_meta["openai/fileParams"]` | **Verified Live**                 | Supports chat file upload transfer (`imageFile`, `imageFiles`), direct publishing, and review mode. Refresh connector if upgrading from an older schema. |
| **Claude** (`claude.ai`, Claude Desktop, Claude Code) | Streamable HTTP + OAuth 2.1                                             | **Supported / Protocol Verified** | Add via `claude mcp add --transport http linkedin-mcp <MCP_URL>` or Custom Connector UI.                                                                 |
| **Cursor**                                            | Streamable HTTP + Bearer / OAuth 2.1                                    | **Supported / Protocol Verified** | See [docs/examples/cursor.mcp.json](examples/cursor.mcp.json).                                                                                           |
| **VS Code** (Copilot MCP)                             | Streamable HTTP + OAuth 2.1 (RFC 9728)                                  | **Supported / Protocol Verified** | See [docs/examples/vscode.mcp.json](examples/vscode.mcp.json).                                                                                           |
| **Gemini CLI**                                        | Streamable HTTP + OAuth                                                 | **Supported / Protocol Verified** | See [docs/examples/gemini-cli.settings.json](examples/gemini-cli.settings.json).                                                                         |
| **Custom Agents / REST**                              | OpenAPI 3.1 + OAuth 2.1                                                 | **Supported**                     | Machine-readable spec at `GET /api/v1/openapi.json` and client config generator at `/integrations`.                                                      |

> **Honest Scope:** Only clients that support remote Streamable HTTP MCP with OAuth 2.1 (or bearer tokens) can connect directly to the hosted endpoint. Client-specific UI restrictions (such as workspace tier requirements in ChatGPT or consumer app limits in Gemini) are governed by each AI platform.

## Connecting to the Hosted Service

- **MCP Endpoint:** `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`
- **Account & LinkedIn Connection:** `https://linkedin-mcp-by-viswa-api.onrender.com/account`

1. Add the MCP endpoint in your client (or use the config generator at `https://linkedin-mcp-by-viswa-api.onrender.com/integrations`).
2. Complete OAuth sign-in in your browser using **Continue with Google** (or email/password).
3. Connect your LinkedIn account once on `/account` (or call `get_linkedin_connect_url`).
4. Choose your preferred **AI Publishing Mode** on `/account`: `Review Mode` (default), `Direct Publishing Mode`, or `Draft-Only Mode`.
