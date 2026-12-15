# 03 — LinkedIn API Feasibility Research

**Verification Date:** 2026-12-15  
**Primary Sources:** Microsoft Learn LinkedIn Developer Documentation, LinkedIn Developer Portal

---

## 1. Developer Application Requirements

| Requirement                          | Official Finding                                                                                                                                                                                                                                                                     | Source & Confidence                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| **App Creation**                     | Created via [LinkedIn Developer Portal](https://www.linkedin.com/developers/) with App Name, LinkedIn Page, Square Logo (>=100x100 px), and Privacy Policy URL.                                                                                                                      | Microsoft Learn (High)                                        |
| **LinkedIn Page Association**        | Every app must be associated with a LinkedIn Company Page; the creator/admin must verify association as a Super Administrator of that Page.                                                                                                                                          | Microsoft Learn (High)                                        |
| **Self-Service Products**            | **Sign In with LinkedIn using OpenID Connect** (`openid`, `profile`, `email`) and **Share on LinkedIn** (`w_member_social`) are self-service under the Products tab.                                                                                                                 | Microsoft Learn (High)                                        |
| **Vetted / Restricted Products**     | **Community Management API** (`r_member_social`, `w_organization_social`, `r_organization_social`) requires formal application review and is typically restricted to registered legal entities with commercial use cases.                                                            | Microsoft Learn (High)                                        |
| **Individual Developer Eligibility** | Individual developers can create apps and use self-service products (`openid`, `profile`, `email`, `w_member_social`), provided they associate a LinkedIn Page they administer. Commercial/public multi-user distribution may trigger review or entity requirements for vetted APIs. | Microsoft Learn (Medium — verify Page creation as individual) |
| **Costs**                            | LinkedIn Developer Portal app creation and self-service APIs are **$0**.                                                                                                                                                                                                             | Microsoft Learn (High)                                        |

---

## 2. Authentication, OAuth 2.0 & Scope Verification

| Aspect                         | Official Behavior                                                                                                                                                                                                                                                                  | Confidence |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| **Authorization Flow**         | Standard 3-legged OAuth 2.0 (`GET https://www.linkedin.com/oauth/v2/authorization`, `POST https://www.linkedin.com/oauth/v2/accessToken`).                                                                                                                                         | High       |
| **OpenID Connect**             | Discovery at `https://www.linkedin.com/oauth/.well-known/openid-configuration`; UserInfo at `https://api.linkedin.com/v2/userinfo` (returns `sub`, `name`, `email`, `picture`).                                                                                                    | High       |
| **PKCE Support**               | LinkedIn's standard server-side 3-legged OAuth relies on `client_secret` (confidential client). PKCE support on LinkedIn's OAuth server is **UNVERIFIED** for public clients — our server is a confidential client, so `client_secret` + `state` + `nonce` must be used.           | Medium     |
| **Access Token Lifetime**      | **60 days** (`expires_in: 5184000` seconds).                                                                                                                                                                                                                                       | High       |
| **Refresh Token Availability** | **CRITICAL:** Programmatic `refresh_token` (365-day fixed window) is **exclusively available to approved Marketing Developer Platform (MDP) partners**. Standard self-service apps do **NOT** receive refresh tokens and must re-authorize users via 3-legged OAuth every 60 days. | High       |
| **Token Revocation**           | LinkedIn members can revoke app access in LinkedIn Settings; API calls then fail with `401 Unauthorized` / `invalid_grant`. Programmatic revocation endpoint availability should be verified during Phase 2 (`UNVERIFIED`).                                                        | Medium     |

### Scope Availability Summary

| Scope                        | Product                          | Availability                       | Meaning                                                                         |
| ---------------------------- | -------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------- |
| `openid`, `profile`, `email` | Sign In with LinkedIn using OIDC | **SELF-SERVICE**                   | Authenticate member, obtain `sub` (`urn:li:person:{sub}`), name, email.         |
| `w_member_social`            | Share on LinkedIn                | **SELF-SERVICE**                   | Create/delete posts, comments, and reactions on behalf of authenticated member. |
| `r_member_social`            | Community Management API         | **REQUIRES APPROVAL / RESTRICTED** | Read member posts, comments, likes; heavily restricted.                         |
| `w_organization_social`      | Community Management API         | **REQUIRES APPROVAL**              | Post/comment/react on behalf of an Organization Page (requires admin ACL).      |
| `r_organization_social`      | Community Management API         | **REQUIRES APPROVAL**              | Read organization posts, comments, reactions, and page analytics.               |

---

## 3. Feature Feasibility Matrix

| Feature                              | Endpoint & Method                                                                                   | Required Scope / Product                                     | Classification                                          | Complexity | MVP?       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------- | ---------- | ---------- |
| Retrieve authenticated user identity | `GET https://api.linkedin.com/v2/userinfo`                                                          | `openid`, `profile`, `email` (Sign In with LinkedIn OIDC)    | **SELF-SERVICE**                                        | Low        | **Yes**    |
| Publish text posts                   | `POST https://api.linkedin.com/rest/posts`                                                          | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Medium     | **Yes**    |
| Publish link/article posts           | `POST https://api.linkedin.com/rest/posts` (`content.article`)                                      | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Low        | **Yes**    |
| Upload & publish images              | `POST /rest/images?action=initializeUpload` + `PUT` binary + `POST /rest/posts`                     | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Medium     | Phase 6    |
| Upload & publish videos              | `POST /rest/videos?action=initializeUpload` + chunked `PUT` + `finalizeUpload` + `POST /rest/posts` | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | High       | Phase 6    |
| Publish documents                    | `POST /rest/documents?action=initializeUpload` + `PUT` + `POST /rest/posts`                         | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Medium     | Phase 6    |
| Publish multiple images              | `POST /rest/posts` (`content.multiImage`)                                                           | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Medium     | Phase 6    |
| Publish polls                        | `POST /rest/posts` (`content.poll`)                                                                 | `w_member_social` (Share on LinkedIn)                        | **SELF-SERVICE**                                        | Medium     | Future     |
| Delete posts                         | `DELETE https://api.linkedin.com/rest/posts/{postUrn}`                                              | `w_member_social` (personal) / `w_organization_social` (org) | **SELF-SERVICE** (personal)                             | Low        | Phase 6    |
| Edit posts                           | `PATCH` / partial update on `/rest/posts/{postUrn}`                                                 | `w_member_social` (restricted by post type)                  | **UNVERIFIED** (varies by version/type)                 | Medium     | Future     |
| Retrieve existing posts              | `GET https://api.linkedin.com/rest/posts`                                                           | `r_member_social` / `r_organization_social`                  | **REQUIRES APPROVAL**                                   | Medium     | No (gated) |
| Create/delete comments & reactions   | Social Actions / Comments / Reactions APIs                                                          | `w_member_social` (write) / `r_member_social` (read)         | **SELF-SERVICE** (write) / **REQUIRES APPROVAL** (read) | Medium     | Future     |
| Retrieve engagement metrics          | Social Metadata / Share Statistics APIs                                                             | `r_member_social` / `r_organization_social`                  | **REQUIRES APPROVAL**                                   | Medium     | No (gated) |
| Manage organization pages            | Organization ACLs + Posts API                                                                       | `w_organization_social`, `r_organization_social`             | **REQUIRES APPROVAL**                                   | High       | No (gated) |
| Schedule posts                       | Application job (`pg-boss`) calling `POST /rest/posts` at `scheduledAt`                             | `w_member_social`                                            | **APPLICATION-MANAGED**                                 | Medium     | Phase 6    |
| Drafts, previews, publishing history | Local PostgreSQL tables                                                                             | None (local app state)                                       | **APPLICATION-MANAGED**                                 | Low        | **Yes**    |
| Profile analytics                    | LinkedIn Member Analytics                                                                           | None (not exposed publicly)                                  | **RESTRICTED / UNSUPPORTED**                            | N/A        | **No**     |
| Retrieve/manage connections          | Connections API                                                                                     | Partner-only                                                 | **RESTRICTED**                                          | N/A        | **No**     |
| Read/send messages                   | Messaging API                                                                                       | Partner-only                                                 | **RESTRICTED**                                          | N/A        | **No**     |
| Edit profile information             | Profile Write API                                                                                   | Not available                                                | **UNSUPPORTED**                                         | N/A        | **No**     |

---

## 4. API Lifecycle, Versioning & Reliability

- **Posts API vs Legacy UGC API:** The **Posts API** (`https://api.linkedin.com/rest/posts`) is the current standard replacing `v2/ugcPosts` and `v2/shares`. All new development must target the versioned `/rest/` API.
- **Required Headers:** Every `/rest/` call must include:
  - `Authorization: Bearer <token>`
  - `LinkedIn-Version: YYYYMM` (e.g., `202601`; monthly versions are supported for a minimum lifecycle window per LinkedIn versioning policy)
  - `X-Restli-Protocol-Version: 2.0.0`
- **Rate Limits:** LinkedIn enforces daily quotas resetting at **midnight UTC** (both per-application and per-member). Exact numeric quotas are not published globally; they appear in the Developer Portal **Analytics** tab after at least one call is made on the current UTC day. Exceeding limits returns `HTTP 429 Too Many Requests`.
- **Ambiguous Publishing Outcomes:** Because `POST /rest/posts` is not inherently idempotent on LinkedIn's side, network timeouts must transition the local attempt to `OUTCOME_UNKNOWN` and notify the user rather than blindly retrying and risking duplicate posts.
