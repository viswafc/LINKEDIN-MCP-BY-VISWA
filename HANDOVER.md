# HANDOVER — LINKEDIN MCP BY VISWA

**Last Updated:** 2026-12-19T15:36:00+05:30  
**Current Milestone:** `v1.0.0` — Final Production Configuration (Google Sign-In & Permanent Google Verification)  
**Current Objective:** Commit & deploy `apps/web/public/google2548e70c21f4478b.html`, configure Render Google OAuth env vars (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`), and verify live Google Site Verification + Google Sign-In while preserving the `v1.0.0` tag/release.  
**Current Branch / Base Branch:** `main` (`6fbefc1`, tag `v1.0.0`)  
**Development Workflow:** Follow **Section 7 (Permanent Development Rule — Delivery First, Risk-Based Verification)** and **Section 8 (Permanent Rule — Google Site Verification Asset)** in `bible.md`.

---

## Release & Production State

- **Live Hosted App / MCP:** `https://linkedin-mcp-by-viswa-api.onrender.com` / `https://linkedin-mcp-by-viswa-api.onrender.com/mcp` (`28` MCP tools).
- **Permanent Google Site Verification:** `apps/web/public/google2548e70c21f4478b.html` must remain unmodified, unauthenticated, and served verbatim at `/google2548e70c21f4478b.html` (HTTP 200, never intercepted by SPA fallback; protected by `bible.md` Section 8).
- **Google Sign-In (`20261219120000_google_signin`):** Implemented OAuth 2.0 + OIDC (`openid email profile` scopes only, PKCE `S256`, JWKS `id_token` validation, stable `googleSubject`, anti-takeover auto-link protection, explicit linking/unlinking on `/account`, `"Continue with Google"` on `/auth`). Requires `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in Render Environment for live Google Sign-In.
- **Active Navigation Indicator:** Fixed in `AppLayout.tsx` + `LandingPage.tsx` with `IntersectionObserver` scroll-spy (`rootMargin: "-88px 0px -55% 0px"`), `scroll-mt-[88px]`, `hashchange`/`popstate`, `aria-current`, and smooth CSS transitions.
- **Live 5-Image Acceptance (2026-12-19 14:22 IST):** Verified 1 public LinkedIn post with 5 certificate images (Google Drive + PDF-to-image conversion), 1,070-char caption, direct publishing, LinkedIn HTTP `201` (`API_ACCEPTED_UNVERIFIED`). `20`-image max supported by implementation and automated tests.
