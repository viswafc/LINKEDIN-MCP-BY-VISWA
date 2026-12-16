# Official LinkedIn Publishing API Research

**Research Date:** 2026-12-16  
**Target API:** LinkedIn REST Posts API  
**Status:** Verified against official Microsoft Learn documentation

## 1. Endpoint & Headers

| Property        | Value                                                               | Source / Evidence                   |
| --------------- | ------------------------------------------------------------------- | ----------------------------------- |
| Endpoint        | `POST https://api.linkedin.com/rest/posts`                          | Microsoft Learn — Posts API         |
| Required Scope  | `w_member_social` (Share on LinkedIn product)                       | Microsoft Learn — Share on LinkedIn |
| Version Header  | `LinkedIn-Version: YYYYMM` (e.g., `202601`, supported >= 12 months) | Microsoft Learn — API Versioning    |
| Protocol Header | `X-Restli-Protocol-Version: 2.0.0`                                  | Microsoft Learn — Posts API         |
| Content-Type    | `application/json`                                                  | Microsoft Learn — Posts API         |
| Success Status  | `201 Created`                                                       | Microsoft Learn — Posts API         |
| Post ID Header  | `x-restli-id` (contains `urn:li:share:...` or `urn:li:ugcPost:...`) | Microsoft Learn — Posts API         |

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
- **Commentary Limit:** Maximum `3000` characters. Exceeding this returns `400 FIELD_LENGTH_TOO_LONG`.
- **Supported Visibility Values (Phase 3):** `"PUBLIC"` and `"CONNECTIONS"`.
- **Provider Idempotency:** No provider-side `Idempotency-Key` header is documented for `POST /rest/posts`. Therefore, application-level `IdempotencyRecord` locking and non-retry on `OUTCOME_UNKNOWN` (5xx / network timeout / missing `x-restli-id`) are mandatory to prevent duplicate posts.
