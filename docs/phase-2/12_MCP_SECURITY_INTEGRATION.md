# 12 — MCP Security Integration

Implemented in [mcpServer.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/mcp/mcpServer.ts) and [app.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/app.ts).

- **Transport Guards:** `hostHeaderValidation` + `originValidation` on `/mcp`.
- **Bearer Auth:** `requireBearerAuth` (`@modelcontextprotocol/express`) enforces valid `jose` JWT (`iss`, `aud = resource`, `exp`, non-revoked `AuthorizationGrant`) when `MCP_REQUIRE_AUTH=true` (mandatory in `NODE_ENV=production`).
- **Tools:** `get_system_info`, `get_service_status`, `get_account_info` (`account:read`), `check_permissions` (`account:read`). Zero publishing tools exposed; zero tokens returned.
