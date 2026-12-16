# Phase 5 — AI Platform Interoperability Matrix

**Verified Date:** 2026-12-16  
**Live Discovery Endpoints:** `GET /api/v1/system/integrations` & `GET /api/v1/openapi.json`

## Platform Compatibility Matrix

| Platform & Surface                                          | Local Support | Remote HTTPS Required | Auth Standard                               | Status                                   | Restrictions                                            |
| ----------------------------------------------------------- | ------------- | --------------------- | ------------------------------------------- | ---------------------------------------- | ------------------------------------------------------- |
| **Cursor** (`.cursor/mcp.json`)                             | YES           | NO                    | OAuth 2.1 + PKCE S256 / Bearer              | Verified locally (protocol)              | Uses `"mcpServers"` + `"url"`                           |
| **VS Code Copilot** (`.vscode/mcp.json`)                    | YES           | NO                    | OAuth 2.1 + PKCE S256 (RFC 9728)            | Verified locally (protocol)              | Uses `"servers"` + `"type": "http"`                     |
| **Gemini CLI** (`~/.gemini/settings.json`)                  | YES           | NO                    | OAuth 2.0/2.1 auto-discovery                | Verified locally (protocol)              | Developer terminal only                                 |
| **Gemini API / AI Studio SDK**                              | YES           | NO                    | REST/OpenAPI (`/api/v1/openapi.json`)       | Verified locally (OpenAPI 3.1)           | Separate from consumer Gemini chat                      |
| **Gemini Consumer App** (Connected Apps)                    | NO            | **YES**               | Remote OAuth 2.1 over HTTPS                 | Documented (pending HTTPS deploy)        | Requires personal account eligibility + HTTPS           |
| **Claude** (`claude.ai` Custom Connectors / Desktop / Code) | CLI/Desktop   | **YES** (web)         | OAuth 2.1 + PKCE S256 + RFC 9728/8414/7591  | Documented (pending public AS hardening) | Web connectors require public HTTPS & OIDC/AS hardening |
| **ChatGPT** (Apps SDK / Developer Mode)                     | NO            | **YES**               | OAuth 2.1 + PKCE S256 + RFC 8707 + DCR/CIMD | Documented (pending HTTPS deploy)        | Developer Mode / paid workspace or directory approval   |
