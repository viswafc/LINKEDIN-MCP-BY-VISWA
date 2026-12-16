# Official LinkedIn Publishing API Research

**Research Date:** 2026-12-16  
**Target API:** LinkedIn REST Posts API  
**Status:** Verified against official Microsoft Learn documentation

## 1. Endpoint & Headers

| Property        | Value                                                                                                   | Source / Evidence                   |
| --------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| Endpoint        | `POST https://api.linkedin.com/rest/posts`                                                              | Microsoft Learn — Posts API         |
| Required Scope  | `w_member_social` (Share on LinkedIn product)                                                           | Microsoft Learn — Share on LinkedIn |
| Version Header  | `LinkedIn-Version: YYYYMM` (default `202611`; active 2026 release, avoids `202601` Jan 15, 2027 sunset) | Microsoft Learn — API Versioning    |
| Protocol Header | `X-Restli-Protocol-Version: 2.0.0`                                                                      | Microsoft Learn — Posts API         |
| Content-Type    | `application/json`                                                                                      | Microsoft Learn — Posts API         |
| Success Status  | `201 Created`                                                                                           | Microsoft Learn — Posts API         |
| Post ID Header  | `x-restli-id` (contains `urn:li:share:...` or `urn:li:ugcPost:...`)                                     | Microsoft Learn — Posts API         |

## 2. Request Body Contract (Personal Text Post)

```json
{
  "author": "urn:li:person:<oidc_sub>",
  "commentary": "<post text, max 3000 characters>",
  "visibility": "PUBLIC",
  "distribution": {
    "feedDistribution": "MAIN_FEED",
    "targetEntities": [],
    "thirdPartyDistributionChannels": []
  },
  "lifecycleState": "PUBLISHED",
  "isReshareDisabledByAuthor": false
}
```

## 3. Verified Constraints & Edge Cases

- **Author URN Mapping:** OpenID Connect `/v2/userinfo` returns a bare `sub` string (verified in Gate C on `linkedin_mcp_dev`). The adapter normalizes bare IDs to `urn:li:person:<sub_id>` via `toPersonAuthorUrn()`.
- **Commentary Limit:** Maximum `3000` characters (`Array.from(text).length` Unicode code-point count). Exceeding this returns `400 FIELD_LENGTH_TOO_LONG`.
- **Supported Visibility Values (Phase 3):** `"PUBLIC"` and `"CONNECTIONS"`.
- **API Version Lifecycle:** Microsoft Learn lists `202601` for sunset on January 15, 2027, and `202611` as the latest active 2026 release (supported >= 12 months). `env.ts` and `.env.example` default `LINKEDIN_API_VERSION` to `202611` while keeping it runtime-configurable via `YYYYMM`.
- **Provider Idempotency:** No provider-side `Idempotency-Key` header is documented for `POST /rest/posts`. Therefore, application-level `IdempotencyRecord` locking and non-retry on `OUTCOME_UNKNOWN` (5xx / network timeout / missing `x-restli-id` / crash recovery) are mandatory to prevent duplicate posts.
