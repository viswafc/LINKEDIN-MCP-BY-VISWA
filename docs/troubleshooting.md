# Troubleshooting

## Local Development

- **`DATABASE_UNAVAILABLE` or HTTP `503` on `/health/ready`:**
  - Verify PostgreSQL is running on `127.0.0.1:5432` and run `npm run doctor`.
  - Ensure migrations are applied: `npx prisma migrate deploy`.
- **`pg_isready` / `psql` not found on Windows:**
  - Add your PostgreSQL `bin` folder (for example, `C:\Program Files\PostgreSQL\17\bin`) to `PATH`.
- **`Missing CSRF token` (`403`) on API mutations:**
  - Web mutations require both the `HttpOnly` session cookie (`credentials: "include"`) and the `x-csrf-token` header obtained from `GET /api/v1/auth/me?refreshCsrf=1` or login.

## OAuth & MCP Connections

- **ChatGPT shows old tool schemas (missing `create_and_publish_post` or `imageFile`):**
  - Open **ChatGPT → Settings → Apps & Connectors**, click **Refresh** on the connector (or remove and re-add `https://linkedin-mcp-by-viswa-api.onrender.com/mcp`).
- **`An account with this email already exists` during Google Sign-In:**
  - By design, Google Sign-In will not auto-link to an existing password account to prevent account takeover. Sign in with your password once and click **Link Google Account** in `/account`.
- **`CONFIGURATION_UNAVAILABLE` (`503`) on `/api/v1/auth/google/start` or `/api/v1/linkedin/connect`:**
  - Confirm `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` or `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET` are set in server environment variables and match the registered callback URLs.
- **Email verification / password reset emails not arriving in hosted sandbox:**
  - Without a custom verified domain on Resend/SMTP, sandbox email delivery is restricted to the provider's verified owner email. Public users should sign in with **Continue with Google**.
- **Schedule rejected (`409`):**
  - Approvals for scheduled posts are bound to exact content, account, visibility, `intendedScheduledForUtc`, and `intendedTimezone`. Editing a draft invalidates pending approvals and schedules.
