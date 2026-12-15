# Security Policy — LINKEDIN MCP BY VISWA

## Reporting a Vulnerability

**Do not open a public GitHub issue for security vulnerabilities, leaked credentials, or exploit details.**

Instead, report vulnerabilities privately to the project maintainer (**VISWA AG**) via GitHub Security Advisories on `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA/security/advisories` or direct private maintainer contact.

## Phase 1 Security Baseline & Limitations

- **Local-Only MCP Endpoint:** In Phase 1, the `/mcp` Streamable HTTP endpoint is restricted to local development (`HOST=127.0.0.1`, localhost `Host` header validation) and **must not** be exposed publicly (`MCP_ENABLED=false` is enforced when `NODE_ENV=production`).
- **Authentication Deferred to Phase 2/4:** Full user authentication, LinkedIn OAuth 2.0/OIDC, AES-256-GCM token encryption, and MCP OAuth 2.1 authorization are scheduled for Phases 2 and 4.
- **No Credential Storage:** Phase 1 stores zero LinkedIn credentials or user secrets. Never commit `.env` files or API keys to Git.
