# Phase 0 Summary — LINKEDIN MCP BY VISWA

**Project:** LINKEDIN MCP BY VISWA  
**Tagline:** Connect once. Manage through any compatible AI.  
**Author:** VISWA AG  
**Repository:** https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA  
**Milestone:** Phase 0 — Feasibility Research and Technical Planning  
**Verification Date:** 2026-12-15  
**Status:** Complete (Documentation Only — Pending Owner Review & Practical Validation)

---

## 1. Executive Overview

Phase 0 evaluated the technical, security, legal, and economic feasibility of building **LINKEDIN MCP BY VISWA**, an open-source, self-hostable, AI-independent Model Context Protocol (MCP) server and minimal web control plane for authorized LinkedIn operations.

### Key Conclusions

1. **Core MVP is Feasible (CONDITIONAL GO — 84/100 Provisional Score):** Self-service LinkedIn products (**Sign In with LinkedIn using OpenID Connect** and **Share on LinkedIn**) provide `openid`, `profile`, `email`, and `w_member_social`, which legitimately enable member identity resolution and personal-profile publishing via the modern **Posts API** (`POST https://api.linkedin.com/rest/posts`).
2. **Critical LinkedIn Constraints Discovered:**
   - **No Programmatic Refresh Tokens for Standard Apps:** LinkedIn restricts `refresh_token` issuance to approved Marketing Developer Platform (MDP) partners. Standard self-service apps receive **60-day access tokens** and must re-authenticate users via 3-legged OAuth upon expiry.
   - **Restricted Scopes:** `r_member_social`, `w_organization_social`, `r_organization_social`, messaging, connections, profile editing, and analytics require **Community Management API** vetting (typically reserved for registered legal entities) or are unsupported. The MVP must not promise these.
3. **MCP & AI Client Interoperability is Strong:** **Streamable HTTP** with **OAuth 2.1 + PKCE (`S256`) + Protected Resource Metadata (`RFC 9728`)** is supported across **Claude** (1 free custom connector, unlimited on Pro/Max), **ChatGPT** (Apps SDK / Developer Mode), **Cursor**, **VS Code**, and **Gemini CLI**. Consumer `gemini.google.com` does not support arbitrary user-configured MCP servers.
4. **Security & Human Approval:** The AI client is treated as an untrusted external caller. LinkedIn tokens never leave the server. Publishing requires an application-bound approval token tied to exact draft content, version, destination account, and schedule—never an AI-supplied `approved=true` flag.
5. **Cost & Hosting:** Local development is **$0/month** (with Cloudflare Tunnel for HTTPS testing). A genuinely always-on public MVP with persistent scheduling (`pg-boss`) requires ~$2–$7/month for compute (e.g., Fly.io or Railway Hobby) paired with **$0/month** Neon PostgreSQL and Cloudflare R2 free tiers, because free-tier web services (e.g., Render Free) sleep after 15 minutes of inactivity.

---

## 2. Deliverable Index

| #   | Document                                                                                                                                        | Purpose                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 00  | [00_PHASE_0_SUMMARY.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/00_PHASE_0_SUMMARY.md)                   | Executive index and high-level Phase 0 synthesis                            |
| 01  | [01_REPOSITORY_AUDIT.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/01_REPOSITORY_AUDIT.md)                 | Git, workspace, environment, and README discrepancy audit                   |
| 02  | [02_PRODUCT_REQUIREMENTS.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/02_PRODUCT_REQUIREMENTS.md)         | Traceable functional (FR) and non-functional (NFR) requirements             |
| 03  | [03_LINKEDIN_API_FEASIBILITY.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/03_LINKEDIN_API_FEASIBILITY.md) | LinkedIn Developer Portal, OAuth, scopes, feature matrix, and API lifecycle |
| 04  | [04_MCP_PROTOCOL_RESEARCH.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/04_MCP_PROTOCOL_RESEARCH.md)       | MCP spec, Streamable HTTP, OAuth 2.1, and TypeScript SDK analysis           |
| 05  | [05_AI_COMPATIBILITY_MATRIX.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/05_AI_COMPATIBILITY_MATRIX.md)   | ChatGPT, Claude, Gemini, Cursor, and VS Code compatibility analysis         |
| 06  | [06_MVP_SCOPE.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/06_MVP_SCOPE.md)                               | MVP scope, exclusions, and measurable acceptance criteria                   |
| 07  | [07_SYSTEM_ARCHITECTURE.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/07_SYSTEM_ARCHITECTURE.md)           | Stack evaluation, modular monolith design, and 9 Mermaid diagrams           |
| 08  | [08_DATABASE_DESIGN.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/08_DATABASE_DESIGN.md)                   | Conceptual PostgreSQL schema, ERD, data dictionary, and isolation           |
| 09  | [09_MCP_TOOL_CONTRACTS.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/09_MCP_TOOL_CONTRACTS.md)             | Detailed contracts for all 21 proposed MCP tools and capability discovery   |
| 10  | [10_AUTHENTICATION_DESIGN.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/10_AUTHENTICATION_DESIGN.md)       | Dual-boundary OAuth 2.1 (MCP) + LinkedIn OAuth 2.0/OIDC design              |
| 11  | [11_SECURITY_THREAT_MODEL.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/11_SECURITY_THREAT_MODEL.md)       | STRIDE threat model, mitigations, and residual risk                         |
| 12  | [12_APPROVAL_WORKFLOW.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/12_APPROVAL_WORKFLOW.md)               | Cryptographically/version-bound human-in-the-loop approval design           |
| 13  | [13_SCHEDULING_DESIGN.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/13_SCHEDULING_DESIGN.md)               | Durable `pg-boss` scheduling, state machine, and reconciliation             |
| 14  | [14_MEDIA_HANDLING.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/14_MEDIA_HANDLING.md)                     | Cross-client media transfer, signed URLs, and LinkedIn media APIs           |
| 15  | [15_INFRASTRUCTURE_AND_COST.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/15_INFRASTRUCTURE_AND_COST.md)   | Free-tier audit, deployment scenarios, and usage cost models                |
| 16  | [16_PRIVACY_AND_COMPLIANCE.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/16_PRIVACY_AND_COMPLIANCE.md)     | LinkedIn terms, retention rules, GDPR/CCPA, and branding/trademark review   |
| 17  | [17_TESTING_STRATEGY.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/17_TESTING_STRATEGY.md)                 | Test pyramid, mocked vs live tests, and manual feasibility experiment       |
| 18  | [18_DEVELOPMENT_ROADMAP.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/18_DEVELOPMENT_ROADMAP.md)           | Phases 0–8, dependencies, critical path, and Git/CI workflow                |
| 19  | [19_RISK_REGISTER.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/19_RISK_REGISTER.md)                       | Prioritized technical, product, security, and legal risk register           |
| 20  | [20_MANUAL_SETUP_CHECKLIST.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/20_MANUAL_SETUP_CHECKLIST.md)     | Step-by-step owner checklist for LinkedIn Developer Portal & local setup    |
| 21  | [21_ARCHITECTURE_DECISIONS.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/21_ARCHITECTURE_DECISIONS.md)     | Architecture Decision Records (ADR-001 through ADR-010)                     |
| 22  | [22_FEASIBILITY_DECISION.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/22_FEASIBILITY_DECISION.md)         | Weighted feasibility scorecard, blockers, and final GO/NO-GO                |
| —   | [REFERENCES.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/REFERENCES.md)                                   | Verified official documentation sources and verification log                |
