# Live LinkedIn Connection Evidence (Gate C)

## 1. Gate C Status

- **LinkedIn Developer App:** **BLOCKED (OWNER ACTION REQUIRED)**
- **Live LinkedIn OAuth:** **BLOCKED** (not executed)
- **`w_member_social`:** **UNVERIFIED**
- **Real LinkedIn Posts Published:** **NO**

## 2. Required Configuration Verified in Codebase

From `apps/api/src/modules/linkedin/linkedinProvider.ts` and `.env.example`:

- **Callback URL:** `http://127.0.0.1:3000/api/v1/linkedin/oauth/callback` (`LINKEDIN_REDIRECT_URI`)
- **Required Environment Variables (in gitignored `.env`):**
  - `LINKEDIN_CLIENT_ID` (currently unset)
  - `LINKEDIN_CLIENT_SECRET` (currently unset)
  - `LINKEDIN_REDIRECT_URI=http://127.0.0.1:3000/api/v1/linkedin/oauth/callback`
  - `LINKEDIN_SCOPES=openid profile email w_member_social`
- **Provider Endpoints:**
  - Authorize: `https://www.linkedin.com/oauth/v2/authorization`
  - Token: `https://www.linkedin.com/oauth/v2/accessToken`
  - UserInfo: `https://api.linkedin.com/v2/userinfo`
- **Required LinkedIn Developer Portal Products:**
  - _Sign In with LinkedIn using OpenID Connect_ (`openid`, `profile`, `email`)
  - _Share on LinkedIn_ (`w_member_social`)

## 3. Owner Action Required to Unblock Gate C

1. Create or open the LinkedIn Developer App at https://www.linkedin.com/developers/ and associate it with a LinkedIn Page.
2. Add _Sign In with LinkedIn using OpenID Connect_ and _Share on LinkedIn_ under Products.
3. Add `http://127.0.0.1:3000/api/v1/linkedin/oauth/callback` under Authorized Redirect URLs.
4. Copy the Client ID and Client Secret directly into local `.env` (never commit `.env` or paste secrets into chat).
5. Start the backend and frontend locally and complete interactive consent to record actual granted scopes and live connection evidence.
