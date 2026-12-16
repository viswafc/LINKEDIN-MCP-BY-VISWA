# Onboarding & Client Configuration Templates

Machine-readable configs are served live at `GET /api/v1/system/integrations`, and OpenAPI 3.1 fallback at `GET /api/v1/openapi.json`.

## Examples (`docs/phase-5/examples/`)

- `cursor.mcp.json` — copy to `.cursor/mcp.json` (`"mcpServers"` + `"url"`)
- `vscode.mcp.json` — copy to `.vscode/mcp.json` (`"servers"` + `"type": "http"`)
- `gemini-cli.settings.json` — merge into `~/.gemini/settings.json` (`"httpUrl"` + `"oauth"`)

> **Important Security Notice:** Never commit personal bearer tokens or LinkedIn credentials to client config files. Always use `${env:LINKEDIN_MCP_ACCESS_TOKEN}` or interactive OAuth 2.1 browser consent.
