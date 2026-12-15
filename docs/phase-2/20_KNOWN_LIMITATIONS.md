# 20 — Known Limitations & Technical Debt

1. **Gate C (Live LinkedIn OAuth) Blocked:** Requires owner's LinkedIn Developer App credentials and interactive consent.
2. **Email Delivery Adapter:** Currently `disabled` by default (`memory` in tests); SMTP/transactional email provider is needed before public SaaS user verification/password recovery.
3. **OAuth 2.1 Consent UI:** `/oauth/authorize` currently serves an authenticated JSON POST endpoint (for programmatic/app consent); a browser HTML consent screen for external AI clients (Claude/ChatGPT/Cursor) should be added in Phase 4 when remote MCP UI flows are wired end-to-end.
4. **Docker Runtime:** Still `NOT RUN` locally (Docker Desktop is not installed; native PostgreSQL 19 is used).
5. **Coverage Targets:** Overall repo coverage is `87.67%` statements / `72.47%` branches (slightly below 90%/85% due to `apps/web/src/services/authApi.ts` and `App.tsx` wrapper branches).
