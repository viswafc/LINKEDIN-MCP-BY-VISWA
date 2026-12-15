# 01 — Repository & Environment Audit

**Verification Date:** 2026-12-15  
**Workspace:** `f:\FREAKY\ANTI_PROJECTS\LINKEDINMCP\LINKEDIN-MCP-BY-VISWA`

---

## 1. Git & Repository State

| Item                  | Observed Value                                                      |
| --------------------- | ------------------------------------------------------------------- |
| Remote URL (`origin`) | `https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA.git`              |
| Current Branch        | `main` (tracking `origin/main`, up to date)                         |
| Latest Commit         | `8066ba7 docs: initialize project vision and technical roadmap`     |
| Working Tree          | Clean (no modified, staged, or untracked files before Phase 0 docs) |
| Existing Files        | `.git/`, `README.md` (161 lines, 8,010 bytes)                       |
| License File          | None yet (MIT proposed in `README.md`, pending owner confirmation)  |

---

## 2. Local Development Environment

| Tool             | Observed Status             | Notes                                                                                      |
| ---------------- | --------------------------- | ------------------------------------------------------------------------------------------ |
| Operating System | Windows                     | PowerShell 5.1 shell                                                                       |
| Node.js          | `v26.7.0`                   | Exceeds MCP TypeScript SDK `>=20` requirement; CI should also test active LTS (Node 22/24) |
| npm              | `11.19.0`                   | Available                                                                                  |
| Git              | `2.56.0.windows.1`          | Available                                                                                  |
| Python           | `3.14.8`                    | Available                                                                                  |
| Docker           | Not installed / not in PATH | Required before Phase 1/7 containerized local Postgres & deployment testing                |

---

## 3. Existing `README.md` Audit & Discrepancies

The existing [README.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/README.md) serves as the initial product specification. Overall, its vision, security posture, and phased roadmap are well-aligned with industry standards. However, Phase 0 research identified the following technical discrepancies and clarifications needed before Phase 1:

| Area in `README.md`             | Discrepancy / Gap Identified                                                                                                  | Resolution for Phase 1+                                                                                                                                                                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Token Refresh & Scheduling**  | Implies seamless long-term background scheduling after connecting once.                                                       | Standard LinkedIn apps **do not receive refresh tokens**; access tokens expire every **60 days**. Scheduled jobs beyond 60 days require proactive re-authentication reminders and a `REAUTHORIZATION_REQUIRED` state.                                                                                                        |
| **Post Management & Analytics** | Lists "Retrieve, edit and delete where authorized" and "Analytics: Real metrics only when permitted" in planned capabilities. | `r_member_social`, `w_organization_social`, `r_organization_social`, and analytics require **Community Management API** approval (typically restricted to registered legal entities). Self-service `w_member_social` supports creating/deleting member posts, comments, and reactions, but reading/analytics are restricted. |
| **AI Compatibility — Gemini**   | Lists "Gemini: MCP-compatible client or function-calling adapter".                                                            | Must distinguish **Gemini CLI / Gemini Enterprise** (native MCP support) from **Consumer Gemini (`gemini.google.com`)** (no arbitrary user-configured MCP servers) and **Gemini API** (requires function-calling adapter or MCP client wrapper).                                                                             |
| **MCP SDK Package**             | References "official MCP TypeScript SDK".                                                                                     | The SDK ecosystem is transitioning from monolithic `@modelcontextprotocol/sdk` (v1) to split packages (`@modelcontextprotocol/server`, `@modelcontextprotocol/client`, `@modelcontextprotocol/node` in v2+), requiring Node.js `>=20`.                                                                                       |
| **Branding & Trademark**        | Project name is `LINKEDIN MCP BY VISWA`.                                                                                      | LinkedIn branding guidelines prohibit implying official endorsement or affiliation. `README.md` already includes an independent disclaimer; public directory listings (ChatGPT/Claude) may require further review of naming/trademark compliance.                                                                            |
| **README Modification**         | Phase 0 prohibits modifying `README.md` without justification.                                                                | `README.md` was **not modified** in Phase 0; discrepancies are documented here for owner review.                                                                                                                                                                                                                             |
