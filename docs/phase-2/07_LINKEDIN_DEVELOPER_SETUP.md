# 07 — LinkedIn Developer Setup (Gate C — Owner Action Required)

Gate C remains **BLOCKED** pending owner registration of a LinkedIn Developer Application at `https://www.linkedin.com/developers/`.

1. Follow [20_MANUAL_SETUP_CHECKLIST.md](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/docs/phase-0/20_MANUAL_SETUP_CHECKLIST.md).
2. Enable self-service products: **Sign In with LinkedIn using OpenID Connect** (`openid`, `profile`, `email`) and **Share on LinkedIn** (`w_member_social`).
3. Set Authorized Redirect URI to `http://127.0.0.1:3000/api/v1/linkedin/oauth/callback`.
4. Add `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` directly into your local `.env` (never paste into chat or commit to Git).
