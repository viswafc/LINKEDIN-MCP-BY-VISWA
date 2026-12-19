# LINKEDIN MCP BY VISWA

**Connect once. Manage through any compatible AI.**

An independent, chat-first, self-hostable Model Context Protocol (MCP) integration for authorized LinkedIn operations.

**Author:** VISWA AG  
**Live App:** `https://linkedin-mcp-by-viswa-api.onrender.com`  
**Public MCP Endpoint:** `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`  
**Release Candidate:** `v1.0.0` (MIT License)  
**Status:** `v1.0.0` Production Release — Stitch SaaS web UI, Google Sign-In OIDC (`openid email profile`), OAuth 2.1 + PKCE, `28` MCP tools (`create_and_publish_post`, native `openai/fileParams` single & multi-image ingestion up to `20` images, WebP->PNG and PDF->PNG conversion, `REVIEW`/`DIRECT`/`DRAFT_ONLY` modes, Little Text commentary escaping) deployed on Render Free + Neon PostgreSQL + Backblaze B2 + Resend. See [PROJECT_STATUS.md](PROJECT_STATUS.md), [INSTALL.md](INSTALL.md), [RELEASE_READINESS.md](RELEASE_READINESS.md), and [v1.0.0 Release Notes](docs/RELEASE_NOTES_v1.0.0.md).

## Vision and objectives

- Enable users to manage LinkedIn content through natural-language conversations in ChatGPT, Claude, Gemini and other compatible AI clients.
- Connect a LinkedIn account through official OAuth authorization and reuse that connection across authorized AI clients.
- Build a provider-independent MCP server with a REST/OpenAPI fallback.
- Avoid mandatory paid AI APIs or social media management subscriptions; hosting and platform access may still incur costs.
- Deliver a secure, multi-user, extensible, self-hostable product with minimal web UI.
- Demonstrate production-quality API engineering, authentication, scheduling, testing, deployment and documentation.

## Intended user journey

1. Register and authorize LinkedIn through the secure web interface.
2. Connect an eligible AI client to the remote MCP endpoint.
3. Ask the assistant to draft, revise, preview or schedule content.
4. Approve the exact content and destination before publishing.
5. Receive a verified result and inspect publishing history through chat.
6. Revoke access or disconnect at any time.

Example: “Draft a professional project announcement, show me a preview, and schedule it for tomorrow at 9 AM in my timezone.”

## Proposed architecture

```mermaid
flowchart TD
    A[ChatGPT] --> M[Remote MCP server]
    B[Claude] --> M
    C[Gemini-compatible client] --> M
    D[Other AI clients] --> M
    E[REST API adapters] --> S[Application services]
    M --> S
    W[Minimal onboarding UI] --> S
    S --> P[(PostgreSQL)]
    S --> J[Persistent job worker]
    S --> L[Official LinkedIn API]
    J --> L
```

AI clients generate content; the server validates requests, enforces permissions and executes authorized operations. No separate AI model subscription is required by the core server.

## Planned capabilities

| Capability         | Scope                                                          |
| ------------------ | -------------------------------------------------------------- |
| Account connection | OAuth, connection status, permissions, disconnect              |
| Drafts             | Create, edit, preview, list and delete                         |
| Publishing         | Approved text posts; media subject to API access               |
| Scheduling         | Persistent jobs, rescheduling, cancellation, timezone handling |
| Calendar           | Upcoming posts and publishing history                          |
| Preferences        | Tone, hashtags and content preferences                         |
| Post management    | Retrieve, edit and delete where authorized                     |
| Analytics          | Real metrics only when permitted                               |
| Engagement         | Comments and reactions where permitted                         |
| Multi-user         | Isolated accounts, sessions and audit trails                   |

Messaging, connection management, profile editing and unrestricted analytics are not promised. LinkedIn permissions and product approvals determine what is possible. No scraping, password collection or unofficial browser automation.

## AI compatibility targets

| Client           | Proposed integration                                                    |
| ---------------- | ----------------------------------------------------------------------- |
| ChatGPT          | Remote MCP / Apps SDK, subject to eligibility and distribution approval |
| Claude           | Remote MCP connector                                                    |
| Gemini           | MCP-compatible client or function-calling adapter                       |
| Cursor / VS Code | MCP client integration                                                  |
| Other agents     | MCP or REST/OpenAPI                                                     |

Compatibility must be verified independently for each client. Consumer plans may restrict custom connectors.

## Proposed MCP tools

| Domain     | Tools                                                                             |
| ---------- | --------------------------------------------------------------------------------- |
| Account    | connect_linkedin, get_account_info, check_permissions, disconnect_linkedin        |
| Drafts     | create_draft, update_draft, list_drafts, preview_post, delete_draft               |
| Publishing | upload_media, publish_post, delete_post                                           |
| Scheduling | schedule_post, reschedule_post, cancel_scheduled_post, get_content_calendar       |
| Management | get_publishing_history, get_post_analytics, get_activity_logs, manage_preferences |

Tool schemas will use validated structured inputs and outputs. Restricted tools will enforce authorization and report unavailable capabilities explicitly.

## Proposed technology stack

TypeScript, Node.js, Express, official MCP TypeScript SDK, Streamable HTTP, REST/OpenAPI, PostgreSQL, Prisma, pg-boss, OAuth 2.0/OIDC, Zod, React, Tailwind CSS, Vitest, Supertest, MCP Inspector, Docker and GitHub Actions. Development environment: Antigravity IDE.

## Security and privacy

- Separate AI-client authorization from LinkedIn OAuth; least-privilege scopes.
- Encrypt tokens at rest; never expose secrets to AI clients or logs.
- Enforce tenant isolation and ownership checks on every operation.
- Bind explicit approval to exact content, destination and scheduled time; invalidate approval on changes.
- Use idempotency keys and reconciliation to prevent duplicate posts; do not blindly retry ambiguous publishing failures.
- Apply rate limits, input validation, prompt-injection defenses and safe error handling.
- Support revocation, expiration, account disconnection and data deletion.
- Keep redacted audit logs and secure configuration outside Git.
- Never claim success until the provider confirms the action.

## Development roadmap

- [x] Phase 0: Verify official LinkedIn API permissions, real publishing feasibility, MCP client eligibility and costs.
- [x] Phase 1: Establish repository, architecture, TypeScript foundation and database schema/migrations.
- [x] Phase 2: Implement user authentication, LinkedIn OAuth, encrypted token storage and live Gate C verification.
- [ ] Phase 3: Implement drafts, previews, approvals and verified text publishing (local implementation & mocked tests complete; live Milestone 3.12 test pending owner approval).
- [x] Phase 4: Implement authenticated MCP server (`21` tools) and OAuth 2.1 authorization hardening (local-only until HTTPS deploy).
- [x] Phase 5: Implement cross-platform integration catalog, config generator and OpenAPI 3.1 fallback.
- [ ] Phase 6: Implement persistent scheduling with leases, calendar/media frontend and mocked media pipeline (live external media/schedule execution disabled).
- [ ] Phase 7: Harden multi-user security, Dockerfiles, Nginx TLS templates, observability and data deletion (Docker container runtime NOT RUN locally).
- [ ] Phase 8: Prepare public distribution, setup/doctor scripts, templates and documentation (not published or released).

## Proposed repository structure

```text
docs/
src/
  auth/
  linkedin/
  mcp/
  drafts/
  publishing/
  scheduling/
  security/
tests/
.github/workflows/
README.md
SECURITY.md
CONTRIBUTING.md
.env.example
```

## Testing and acceptance criteria

Each phase must pass review before the next begins. Unit, integration and end-to-end tests will cover authorization, tenant isolation, token expiry, approval invalidation, scheduling across restarts, timezone handling, duplicate prevention, provider errors and MCP tool contracts. Real publishing tests require explicit authorization and verified provider responses. No fabricated metrics or placeholder functionality will be represented as working.

## Installation and deployment

Phase 1 provides a local TypeScript npm workspace monorepo (`apps/api`, `apps/web`, `packages/shared`) with Prisma PostgreSQL schema/migrations, a local-only MCP Streamable HTTP foundation, Docker configuration, and GitHub Actions CI.

Prerequisites: Node.js `>=22.0.0`, npm `>=10.0.0`, and PostgreSQL 16+ (or Docker Desktop).

```bash
npm ci
npm run setup
npm run db:migrate:deploy
npm run doctor
npm run dev
```

Run quality checks across all workspaces:

```bash
npm run check
npm run test:coverage
```

See [docs/phase-8/INSTALLATION_AND_TROUBLESHOOTING.md](docs/phase-8/INSTALLATION_AND_TROUBLESHOOTING.md) and [docs/phase-1/04_LOCAL_SETUP_GUIDE.md](docs/phase-1/04_LOCAL_SETUP_GUIDE.md) for Windows, macOS, Linux, and Docker instructions. Never commit `.env` or credentials.

## Contribution and licensing

Use focused branches, descriptive commits, reviewed pull requests and tests. Report security vulnerabilities privately to the maintainer rather than publishing secrets or exploit details in issues. Licensed under the [MIT License](LICENSE). Third-party dependencies remain subject to their respective licenses.

## Official references

- [Model Context Protocol](https://modelcontextprotocol.io/)
- [LinkedIn developer documentation](https://learn.microsoft.com/en-us/linkedin/)
- [LinkedIn developer portal](https://www.linkedin.com/developers/)
- [OpenAI Apps SDK](https://developers.openai.com/apps-sdk/)
- [Anthropic documentation](https://docs.anthropic.com/)
- [Gemini API documentation](https://ai.google.dev/gemini-api/docs)

## Disclaimer

Independent project by VISWA AG. Not affiliated with, endorsed by or an official product of LinkedIn, Microsoft, OpenAI, Anthropic or Google. All integrations must comply with applicable platform terms and permissions.
