# 18 — Development Roadmap & Engineering Workflow

**Verification Date:** 2026-12-15

---

## 1. Phased Roadmap & Critical Path

**Critical Path:** `Phase 0` -> `Phase 1` -> `Phase 2` -> `Phase 3` -> `Phase 4` -> `Phase 5` (MVP Complete).

| Phase                           | Objectives & Key Deliverables                                                                                                                                 | Dependencies | Effort Est. | Approval Gate                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------- | ---------------------------------------------- |
| **0: Feasibility & Planning**   | Complete research, architecture, security, DB, and tool contract docs.                                                                                        | None         | Done        | **Owner sign-off + Manual LinkedIn App check** |
| **1: Project Foundation**       | Monorepo/modular TypeScript setup, Express, Prisma + PostgreSQL schema, Zod config, Pino logger, Vitest, GitHub Actions CI.                                   | Phase 0      | 3–5 days    | CI green + DB migrations apply cleanly         |
| **2: Auth & LinkedIn OAuth**    | Web user auth (Argon2id + sessions), AES-256-GCM key manager, LinkedIn OAuth 2.0/OIDC (`state`, `nonce`), `encrypted_credentials`, disconnect/purge.          | Phase 1      | 4–6 days    | Live LinkedIn OAuth + `userinfo` verified      |
| **3: Publishing Engine**        | Versioned drafts, preview formatter, bound human approval UI (`/approve/:id`), idempotent `POST /rest/posts`, `OUTCOME_UNKNOWN` handling, publishing history. | Phase 2      | 5–7 days    | Mocked + 1 authorized live test post verified  |
| **4: Universal MCP Server**     | Streamable HTTP (`/mcp`), OAuth 2.1 + PKCE + `.well-known` discovery + DCR, all MVP MCP tools + `structuredContent` + capability discovery.                   | Phase 2, 3   | 5–7 days    | MCP Inspector passes all tool & auth checks    |
| **5: Cross-Platform AI & REST** | End-to-end tests with Claude Custom Connector, Cursor/VS Code, ChatGPT Developer Mode (if eligible), plus OpenAPI REST fallback.                              | Phase 4      | 4–5 days    | **MVP Gate:** >=1 AI client E2E verified       |
| **6: Media & Scheduling**       | `pg-boss` worker, timezone/UTC scheduling, Cloudflare R2 signed uploads, LinkedIn Images/Documents/Videos APIs, calendar, preferences, audit logs.            | Phase 5      | 7–10 days   | Worker restart + media upload + DST tests pass |
| **7: Production Hardening**     | Security audit, rate limiting, Docker Compose / Fly.io / Railway deployment configs, observability, backup/restore runbook.                                   | Phase 6      | 4–6 days    | Load, security & isolation suite 100% green    |
| **8: Public Distribution**      | Privacy Policy, ToS, MIT `LICENSE`, trademark/naming check, ChatGPT/Claude directory submissions, Community Management API application (optional).            | Phase 7      | 3–5 days    | Legal/policy checklist & public release        |

---

## 2. Git & Engineering Workflow

- **Branches:** `main` (protected), `feat/<scope>-<short-desc>`, `fix/<scope>-<short-desc>`, `docs/<short-desc>`, `chore/<short-desc>`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `security:`).
- **PR & CI Gates:** Every PR requires typecheck (`tsc --noEmit`), lint, Vitest suite, secret scanning (Gitleaks / GitHub Secret Scanning), and `npm audit --audit-level=high`.
- **Versioning & Releases:** Semantic Versioning (`v0.1.0` for MVP, `v1.0.0` at Phase 8), automated via release tags and `CHANGELOG.md`.
