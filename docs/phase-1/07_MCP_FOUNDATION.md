# 07 — MCP Server Foundation

## Transport & Protocol

- **SDK:** `@modelcontextprotocol/server` (`2.5.0`), `@modelcontextprotocol/express` (`2.0.2`), `@modelcontextprotocol/node` (`2.1.2`).
- **Transport:** Streamable HTTP mounted at `/mcp` via `createMcpHandler` + `toNodeHandler`.
- **Security Posture (Phase 1):** Protected by `hostHeaderValidation` and `originValidation` (`127.0.0.1`, `localhost`). Automatically forbidden in `NODE_ENV=production` (`MCP_ENABLED=false` enforced by `parseEnv()`) until OAuth 2.1 is built in Phase 4.

## Registered Read-Only Tools

1. `get_system_info`: Returns `SystemInfoResponse` (`structuredContent` + JSON `text`) with `readOnlyHint: true`. Explicitly reports `linkedinIntegration.available: false`.
2. `get_service_status`: Returns `ServiceStatusToolOutput` (`structuredContent` + JSON `text`) with live uptime, bounded DB readiness status, and explicit non-implementation of LinkedIn features.

## Verification

Verified programmatically via `@modelcontextprotocol/client` (`Client` + `StreamableHTTPClientTransport`): initialization, `tools/list`, valid calls, invalid `.strict()` argument rejection (`isError: true`), unknown tool rejection, DNS rebinding (`Host` 403), Origin rejection (`403`), and disabled state in production (`404`).
