# 04 — MCP Protocol Research

**Verification Date:** 2026-12-15  
**Primary Sources:** Model Context Protocol Specification (`modelcontextprotocol.io`), Official TypeScript SDK

---

## 1. Protocol & Transport Analysis

| Transport           | Mechanism                                                                                                                                     | Remote Suitability                                                                                                  | Verdict                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| **Streamable HTTP** | Single HTTPS endpoint (e.g., `/mcp`) supporting JSON-RPC over `POST`, optional SSE streaming upgrades, and `Mcp-Session-Id` session tracking. | **Primary standard** for remote MCP servers across Claude, ChatGPT, Cursor, VS Code, and Gemini Enterprise/CLI.     | **RECOMMENDED (Primary)**           |
| **STDIO**           | Local subprocess communicating over `stdin`/`stdout`.                                                                                         | Local desktop/IDE only; incompatible with remote multi-tenant SaaS or web AI clients; excluded from MCP OAuth spec. | **Optional local CLI wrapper only** |
| **Legacy HTTP/SSE** | Separate `/sse` GET stream + `/messages` POST endpoint.                                                                                       | Deprecated by MCP spec and Anthropic for new remote integrations; stateful socket issues on serverless/proxies.     | **NOT RECOMMENDED**                 |

---

## 2. Authorization & Security Specification

The MCP specification defines transport-level authorization for HTTP transports based on **OAuth 2.1**:

- **MCP Server = OAuth 2.1 Resource Server:** Validates bearer tokens (`RFC 6750`); never forwards upstream LinkedIn tokens.
- **Standards Required for Broad Client Compatibility:**
  - **OAuth 2.1** (PKCE with `S256` mandatory, exact redirect URI matching, no implicit grant).
  - **Protected Resource Metadata (`RFC 9728`):** Served at `/.well-known/oauth-protected-resource` (plus `WWW-Authenticate` header on `401 Unauthorized`).
  - **Authorization Server Metadata (`RFC 8414`):** Served at `/.well-known/oauth-authorization-server`.
  - **Dynamic Client Registration (`RFC 7591`):** Required by clients like Claude and Cursor for automated onboarding, alongside Client ID Metadata Documents (CIMD) for ChatGPT.
  - **Resource Indicators (`RFC 8707`):** Binds issued tokens to the exact MCP server resource URI (`aud` claim).

---

## 3. Core MCP Capabilities Used

- **Tool Discovery & Schemas:** `tools/list` exposes JSON Schema inputs and `outputSchema` (JSON Schema 2020-12) for structured validation.
- **Structured Tool Results (`structuredContent`):** Tools return both human-readable `content` blocks for the LLM and machine-parseable `structuredContent` matching `outputSchema`.
- **Tool Annotations:** Advisory hints (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) guide client UI confirmation prompts. Per MCP spec, clients treat annotations as untrusted hints; our server still enforces independent approval.
- **Elicitation (Form Mode / URL Mode):** Allows servers to request out-of-band URL navigation (e.g., OAuth sign-in or approval confirmation page). _Client support varies_, so tools must also return clear approval URLs in `structuredContent` and `content` as a universal fallback.
- **Resources & Prompts:** Optional for exposing draft templates or content guidelines; not required for MVP core tools.

---

## 4. Official TypeScript SDK & Node.js Compatibility

- **SDK Evolution:** The TypeScript MCP ecosystem is moving from the monolithic v1 package (`@modelcontextprotocol/sdk`) to v2+ split packages (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`, `@modelcontextprotocol/node`).
- **Node.js Requirement:** **Node.js `>=20`** is required (utilizes `AbortSignal.any` and modern Web/Fetch primitives). Our local environment (`v26.7.0`) satisfies this; Phase 1 should pin `engines: { "node": ">=20.0.0" }` and target `@modelcontextprotocol/sdk` (latest stable v1 or v2 `@modelcontextprotocol/server` once verified at Phase 1 start).
- **Schema Validation:** Zod is natively integrated with the TypeScript SDK for tool input/output validation.
