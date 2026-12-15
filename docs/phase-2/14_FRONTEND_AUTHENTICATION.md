# 14 — Frontend Authentication Experience

Implemented in [AuthPage.tsx](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/pages/AuthPage.tsx), [AccountPage.tsx](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/pages/AccountPage.tsx), and [authApi.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/web/src/services/authApi.ts).

- **Session & CSRF:** Uses `credentials: "include"` (`HttpOnly` cookie) + in-memory `csrfToken` React state (zero `localStorage` tokens).
- **Accurate States:** Displays `Configuration Unavailable` when LinkedIn OAuth is unconfigured, `CONNECTED` / `REAUTHORIZATION_REQUIRED` / `DISCONNECTED` badges, confirmation prompt before disconnect, and OAuth grant revocation.
