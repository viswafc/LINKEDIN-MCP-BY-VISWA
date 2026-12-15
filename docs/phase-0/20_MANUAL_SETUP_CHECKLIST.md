# 20 — Manual Setup Checklist (Project Owner)

**Verification Date:** 2026-12-15  
**Note:** Do NOT execute these steps until ready to validate LinkedIn API access, and **never** commit credentials or paste secrets into chat.

---

## 1. LinkedIn Developer Portal Setup

1. **Create or Verify a LinkedIn Company Page** (required by LinkedIn Developer Portal to associate a developer app):
   - Ensure you are a **Super Administrator** of the Page.
2. **Create the LinkedIn Developer App:**
   - Go to [LinkedIn Developer Portal](https://www.linkedin.com/developers/) -> **Create app**.
   - **App Name:** `LINKEDIN MCP BY VISWA` (or local dev test name).
   - **LinkedIn Page:** Select your administered Page.
   - **App Logo:** Upload a square logo (`>= 100x100` px).
   - **Privacy Policy URL:** Provide a valid public URL (e.g., GitHub Pages / project docs URL for dev testing).
3. **Verify Page Association:**
   - Under **Settings** -> **Verify**, generate the verification URL and confirm as Page Super Admin.
4. **Enable Self-Service Products:**
   - Open the **Products** tab and request/add:
     1. **Sign In with LinkedIn using OpenID Connect** (`openid`, `profile`, `email`)
     2. **Share on LinkedIn** (`w_member_social`)
   - Confirm all 4 scopes appear under the **Auth** tab.
5. **Configure OAuth 2.0 Redirect URLs (Phase 2):**
   - Add local callback: `http://localhost:3000/auth/linkedin/callback` (and staging HTTPS callback later).
6. **Record Credentials Securely:**
   - Copy `Client ID` and `Client Secret` into your local `.env` file only (gitignored).

---

## 2. Local Development Prerequisites (Before Phase 1)

- [ ] Confirm **Node.js `>=20`** (`v26.7.0` detected locally; recommend also testing Node 22/24 LTS).
- [ ] Install **Docker Desktop** (for local PostgreSQL 16+ container and Phase 7 builds) _or_ create a free **Neon PostgreSQL** project.
- [ ] Install **`cloudflared`** (Cloudflare Tunnel CLI) for exposing `localhost` over HTTPS when testing remote MCP clients (Claude, ChatGPT, Cursor).
- [ ] Confirm license choice (**MIT**) and add `LICENSE` file in Phase 1.
