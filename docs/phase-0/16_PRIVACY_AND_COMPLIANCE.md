# 16 — Privacy, Compliance & Distribution

**Verification Date:** 2026-12-15

---

## 1. LinkedIn Developer Agreement & API Terms

- **No Scraping / No Password Collection:** Strictly prohibited. Our architecture uses official OAuth 2.0/OIDC and `/rest/` APIs exclusively.
- **No Selling/Transferring Data or AI Training:** LinkedIn member data cannot be sold, exported to external CRMs, or used to train AI models. Our server never exposes raw LinkedIn tokens and only returns user-scoped operational data.
- **Data Caching & Retention:** LinkedIn imposes strict retention/caching limits (commonly 24–48 hours for social feed/community data). Our MVP only stores:
  - User-authored drafts (owned by the user, not scraped from LinkedIn).
  - Minimal account identity (`urn:li:person:...`, display name, email) for session binding.
  - Application-recorded `published_posts` URNs/timestamps, purged immediately upon account disconnection or deletion.

---

## 2. Privacy Policy, Terms of Service & User Rights

- **Mandatory Public URLs:** LinkedIn Developer Portal, OpenAI Apps Directory, and Claude Connector Directory all require a valid, publicly accessible **Privacy Policy URL** and **Terms of Service URL**.
- **GDPR / CCPA Alignment:**
  - Explicit consent during LinkedIn OAuth and MCP OAuth.
  - Self-service data export (`JSON` of drafts/history) and full account deletion (hard purge of tokens, drafts, and history within 24 hours).

---

## 3. Branding & Trademark Evaluation

- **Project Name:** `LINKEDIN MCP BY VISWA`
- **LinkedIn Trademark Rules:** Product names and branding must not imply official endorsement, partnership, or ownership by LinkedIn Corporation.
- **Assessment:** `README.md` already includes an explicit non-affiliation disclaimer. However, for **public directory distribution** (ChatGPT App Directory, Claude Directory) or **LinkedIn App Review**, using `"LinkedIn"` as the leading word in the product title may trigger trademark/naming review objections (e.g., _"MCP Connector for LinkedIn by Viswa"_ is safer than _"LinkedIn MCP"_).
- **Recommendation:** Preserve `LINKEDIN MCP BY VISWA` as the repository/project identity during Phases 0–7 per owner instruction, and flag **directory display name review** for owner decision before Phase 8 public submission.

---

## 4. Legal Questions Requiring Professional Review (Before Public SaaS Launch)

1. Whether offering a hosted multi-tenant SaaS version requires formal LinkedIn Partner review beyond self-service `Share on LinkedIn` terms.
2. Jurisdictional privacy compliance (GDPR Data Processing Addendum / Indian DPDP Act / CCPA) for hosted user data.
3. Trademark clearance for public directory listings.
