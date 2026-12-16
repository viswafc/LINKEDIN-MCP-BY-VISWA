# Privacy Policy Draft — LINKEDIN MCP BY VISWA

> **Notice:** This is a template draft for self-hosted operators preparing public deployment. Operators must customize jurisdiction-specific contact details and legal disclosures prior to public launch.

1. **Data Collected:** Local account registration details (display name, email, Argon2id password hash), LinkedIn OAuth profile subject/display info/granted scopes (`openid`, `profile`, `email`, `w_member_social`), AES-256-GCM encrypted LinkedIn OAuth tokens, user-created drafts, scheduling preferences, and security audit event metadata.
2. **How Data Is Used:** Strictly to authenticate user sessions, issue scoped OAuth 2.1 tokens to user-authorized MCP clients, prepare drafts, and execute user-approved LinkedIn posts via official LinkedIn APIs.
3. **Token Protection & AI Isolation:** LinkedIn access tokens and credentials are never shared with AI assistants (ChatGPT, Claude, Gemini, Cursor, VS Code), never logged, and never exposed in API responses.
4. **No AI Training or Scraping:** User content is not used to train external AI models, and the application performs zero LinkedIn scraping or password-based automation.
5. **User Control & Deletion:** Users can revoke AI client OAuth grants, disconnect LinkedIn accounts (`DELETE /api/v1/linkedin/accounts/:id` — deletes encrypted tokens and cancels pending schedules), or permanently delete their local account (`DELETE /api/v1/auth/account`).
6. **Non-Affiliation:** Independent software by VISWA AG; not affiliated with or endorsed by LinkedIn Corporation, Microsoft, OpenAI, Anthropic, or Google.
