# 22 — Feasibility Decision & Scorecard

**Verification Date:** 2026-12-15

---

## 1. Weighted Feasibility Scorecard

| Criterion                              | Weight   | Score (0–5) | Weighted Points | Evidence & Justification                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | -------- | ----------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **LinkedIn Publishing Feasibility**    | 25%      | **4.0 / 5** | **20.0**        | Self-service `Share on LinkedIn` (`w_member_social`) + `Sign In with LinkedIn OIDC` legitimately support personal-profile text/link/media publishing via `/rest/posts`. Deducted 1.0 pt because standard apps get **no refresh tokens** (60-day re-auth) and org/read/analytics scopes require vetted Community Management API approval. |
| **Cross-Platform AI Interoperability** | 20%      | **4.0 / 5** | **16.0**        | Streamable HTTP + OAuth 2.1 works natively on Claude (1 free connector), ChatGPT (Developer Mode/Apps SDK), Cursor, VS Code, and Gemini CLI. Deducted 1.0 pt because Consumer Gemini (`gemini.google.com`) lacks user-configured custom MCP support.                                                                                     |
| **Security & Privacy**                 | 20%      | **4.5 / 5** | **18.0**        | Dual-boundary OAuth, AES-256-GCM token encryption, tenant isolation, and version-bound human approval mitigate prompt injection and token theft.                                                                                                                                                                                         |
| **Cost Feasibility**                   | 15%      | **4.0 / 5** | **12.0**        | $0 local dev (with Cloudflare Tunnel) and $0 core AI fees. Deducted 1.0 pt because reliable always-on `pg-boss` scheduling requires ~$2–$7/mo compute (free tiers sleep).                                                                                                                                                                |
| **Technical Maintainability**          | 10%      | **4.5 / 5** | **9.0**         | TypeScript + Express + Prisma + `pg-boss` + Zod modular monolith is clean, well-typed, and portable.                                                                                                                                                                                                                                     |
| **Public Distribution Feasibility**    | 10%      | **3.5 / 5** | **7.0**         | Open-source self-hosting is straightforward; public directory submissions (OpenAI/Claude) and LinkedIn trademark/naming rules require policy review and hosted Privacy/ToS pages.                                                                                                                                                        |
| **TOTAL**                              | **100%** | —           | **82.0 / 100**  | **Provisional GO (80–100 band), recorded as CONDITIONAL GO pending manual validation**                                                                                                                                                                                                                                                   |

---

## 2. Mandatory Blocker Check

- [x] **Legitimate path to personal-profile publishing?** YES (`Share on LinkedIn` / `w_member_social` + `POST /rest/posts`).
- [x] **Feasible authenticated AI client integration?** YES (Claude, Cursor, VS Code, ChatGPT Developer Mode via Streamable HTTP + OAuth 2.1).
- [x] **Unresolved critical security risks?** NO (all critical STRIDE threats have concrete architectural mitigations).
- [x] **Prohibited API usage?** NO (100% official OAuth & REST APIs; zero scraping/automation).
- [x] **Unacceptable mandatory costs?** NO ($0 local dev; $0 core AI fees; ~$2–$7/mo optional for always-on public scheduling).

---

## 3. Final Decision: **CONDITIONAL GO (Provisional 82/100)**

Documentation-based research confirms **GO** (82/100). However, per Phase 0 rules, this remains **CONDITIONAL GO** until the owner completes the **4-step Manual Feasibility Experiment** (creating the LinkedIn Developer App, verifying Page association, and confirming 1 live `w_member_social` text post + 1 MCP client connection) before Phase 2/3 implementation.
