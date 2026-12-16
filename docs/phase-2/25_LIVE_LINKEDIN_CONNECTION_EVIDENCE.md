# Live LinkedIn Connection Evidence (Gate C)

## 1. Gate C Status

- **LinkedIn Developer App:** **CONFIGURED** (in gitignored `.env`)
- **Live LinkedIn OAuth:** **PASS** (2026-12-16)
- **Provider Identity (`/v2/userinfo`):** **VERIFIED**
- **Actual Granted Scopes:**
  - `openid`: **GRANTED**
  - `profile`: **GRANTED**
  - `email`: **GRANTED**
  - `w_member_social`: **GRANTED**
- **Refresh Token Issued:** **NO** (`hasRefreshToken: false`; access token TTL ~60 days, expires `2027-02-14`)
- **Real LinkedIn Posts Published:** **NO**

## 2. Sanitized Verification Record

- **Callback URL:** `http://127.0.0.1:3000/api/v1/linkedin/oauth/callback`
- **Account State in `linkedin_mcp_dev`:** `provider: "linkedin"`, `status: "CONNECTED"`
- **Encrypted Credential State:** `status: "ACTIVE"`, `keyVersion: 1`, `ivLen: 12`, `tagLen: 16`, `cipherLen: 350` (AES-256-GCM + AAD)
- **OAuth Transaction Replay Protection:** `consumedAt` populated; replay rejected.
- **Disconnect & Reconnect:** Live disconnect deleted `EncryptedCredential` and logged `LINKEDIN_ACCOUNT_DISCONNECTED`; live reconnect restored `CONNECTED` + `ACTIVE` encrypted credential and redirected back to the Account & Connections page.
- **Log Redaction Check:** `0` occurrences of client secrets or bearer/access tokens in backend runtime logs.
