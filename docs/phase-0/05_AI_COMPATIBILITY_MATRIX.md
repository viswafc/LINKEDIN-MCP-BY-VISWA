# 05 — Cross-Platform AI Compatibility Matrix

**Verification Date:** 2026-12-15  
**Principle:** The server remains 100% AI-provider independent. Compatibility is achieved by adhering strictly to MCP Streamable HTTP + OAuth 2.1, with a REST/OpenAPI fallback for non-MCP agents.

---

## 1. Platform-by-Platform Findings

### 1.1 ChatGPT (OpenAI Apps SDK)

- **Framework:** OpenAI Apps SDK is built directly on MCP, supporting Streamable HTTP and SSE over public HTTPS.
- **Eligibility & Plans:** Custom MCP connectors can be tested in **Developer Mode**; **ChatGPT Business, Enterprise, and Edu** include workspace RBAC controls for custom connectors. Free consumer tier availability for arbitrary custom connectors is restricted/evolving (`UNVERIFIED` for all free accounts).
- **Auth:** Supports OAuth 2.1 with `.well-known/oauth-protected-resource`, PKCE, CIMD, and DCR.
- **Public Distribution:** Requires submitting to OpenAI's App Directory review, adhering to strict tool naming/safety rules, privacy policy, and terms of service.

### 1.2 Claude (Anthropic)

- **Remote MCP:** Native **Custom Connectors** via **Streamable HTTP** (`Settings -> Connectors -> Add custom connector` on web/mobile, or `claude mcp add --transport http` in Claude Code). Legacy SSE is deprecated.
- **Plans:** **Free plan allows 1 custom connector**; **Pro & Max** allow unlimited custom connectors; **Team & Enterprise** support org-wide connector management.
- **Auth & Approvals:** Native OAuth 2.1 + PKCE + DCR via `/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`. Built-in human-in-the-loop tool approval prompts.

### 1.3 Gemini (Google)

- **Consumer Web App (`gemini.google.com`):** Does **NOT** support arbitrary user-configured custom MCP servers (uses curated Google Workspace extensions; broader Connected Apps Platform MCP support is rolling out).
- **Gemini Enterprise:** Supports Custom MCP Server Data Stores via **Streamable HTTP** + OAuth 2.0.
- **Gemini CLI & Code Assist:** Native MCP support (Stdio, SSE, Streamable HTTP).
- **Gemini API / SDK:** Does not host remote MCP servers natively; integrates via function-calling adapters or the REST/OpenAPI layer.

### 1.4 Cursor & VS Code

- **Support:** Both support remote MCP servers via **Streamable HTTP** (`~/.cursor/mcp.json` or `.vscode/mcp.json`).
- **Auth & Approvals:** Native OAuth 2.1 + PKCE + DCR with local loopback redirects (e.g., `http://localhost:8787/callback`). Both prompt users before executing write/destructive tools.

---

## 2. Compatibility Matrix

| Client                                    | Remote MCP (Streamable HTTP) | Local MCP (`stdio`) | OAuth 2.1 + PKCE    | Write Tools | Native Tool Approval | Media Transfer                                 | Subscription Required            | Integration Priority                       |
| ----------------------------------------- | ---------------------------- | ------------------- | ------------------- | ----------- | -------------------- | ---------------------------------------------- | -------------------------------- | ------------------------------------------ |
| **Claude (Web/Desktop/Code)**             | **Yes**                      | Yes (Desktop/Code)  | **Yes** (DCR)       | **Yes**     | **Yes**              | Limited (text/base64; use signed URL fallback) | **No** (1 free connector)        | **P0 (MVP Target)**                        |
| **ChatGPT (Apps SDK)**                    | **Yes**                      | No                  | **Yes** (CIMD/DCR)  | **Yes**     | **Yes**              | Limited (UI widgets / signed URL fallback)     | Developer Mode / Paid tiers vary | **P1**                                     |
| **Cursor**                                | **Yes**                      | Yes                 | **Yes** (Loopback)  | **Yes**     | **Yes**              | Limited (signed URL fallback)                  | Free/Pro Cursor                  | **P1 (Dev/Testing)**                       |
| **VS Code (Copilot)**                     | **Yes**                      | Yes                 | **Yes** (Loopback)  | **Yes**     | **Yes**              | Limited (signed URL fallback)                  | Free/Copilot                     | **P1 (Dev/Testing)**                       |
| **Gemini CLI / Code Assist**              | **Yes**                      | Yes                 | Configurable        | **Yes**     | **Yes**              | Limited                                        | Free tier / API key              | **P2**                                     |
| **Gemini Enterprise**                     | **Yes**                      | No                  | **Yes** (OAuth 2.0) | **Yes**     | Admin-configured     | Limited                                        | Enterprise                       | **P3**                                     |
| **Gemini Consumer (`gemini.google.com`)** | **No** (user custom)         | No                  | N/A                 | N/A         | N/A                  | N/A                                            | N/A                              | **Unsupported (use REST/OpenAPI adapter)** |
| **Custom AI Agents**                      | **Yes** (MCP or REST)        | Optional            | **Yes** (OAuth 2.1) | **Yes**     | App-controlled       | Direct HTTPS upload                            | None                             | **P2 (REST/OpenAPI)**                      |
