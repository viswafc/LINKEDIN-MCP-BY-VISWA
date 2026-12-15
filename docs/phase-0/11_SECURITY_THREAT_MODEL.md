# 11 — Security Threat Model (STRIDE)

**Verification Date:** 2026-12-15  
**Core Assumption:** The AI assistant and its prompt context are **untrusted external clients**. All security invariants are enforced server-side.

---

## 1. STRIDE Threat Matrix

| Threat                                       | Category                | Severity     | Likelihood | Mitigation                                                                                                                                                                  | Residual Risk                                           |
| -------------------------------------------- | ----------------------- | ------------ | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Prompt Injection -> Unauthorized Publish** | Elevation / Tampering   | **Critical** | High       | AI cannot supply `approved=true`. Publishing requires an out-of-band human-signed `approval_id` bound to `draft_version_id` + `content_hash` via authenticated web session. | Low (user still responsible for reading approval page). |
| **LinkedIn Token Theft via AI Context**      | Info Disclosure         | **Critical** | Medium     | LinkedIn tokens never leave the server, never enter MCP responses or logs, and are encrypted at rest with AES-256-GCM.                                                      | Very Low.                                               |
| **Cross-Tenant Data Leakage**                | Info Disclosure         | **Critical** | Low        | `user_id` derived strictly from verified OAuth 2.1 `sub` claim; repository-level `WHERE user_id = ?` on all queries; automated isolation tests.                             | Very Low.                                               |
| **Tool Poisoning / Schema Spoofing**         | Tampering               | High         | Low        | Server owns tool definitions; Zod validates all inputs/outputs; `structuredContent` conforms to strict `outputSchema`.                                                      | Low.                                                    |
| **Duplicate Publishing on Timeout/Retry**    | Repudiation / Integrity | High         | Medium     | Unique `idempotency_key` in `publishing_attempts`; single-use `CONSUMED` approval state; `OUTCOME_UNKNOWN` halts blind retries.                                             | Low.                                                    |
| **OAuth Redirect Manipulation**              | Spoofing                | High         | Medium     | Exact redirect URI matching (`OAuth 2.1`); mandatory PKCE (`S256`); cryptographic `state` bound to session.                                                                 | Very Low.                                               |
| **Token Replay / Cross-Service Token Reuse** | Spoofing                | High         | Low        | `RFC 8707` Resource Indicators (`aud` validation) + `iss` + short-lived MCP access tokens (<=60m) + rotating MCP refresh tokens.                                            | Very Low.                                               |
| **CSRF on Web Approval / OAuth**             | Tampering               | High         | Medium     | `SameSite=Lax` + `HttpOnly` + `Secure` cookies, CSRF tokens on state-changing web forms, OAuth `state` parameter.                                                           | Very Low.                                               |
| **SSRF via Link Previews / Media URLs**      | Tampering               | Medium       | Medium     | Do not fetch arbitrary user-supplied URLs from server; pass article URLs as metadata to LinkedIn or use signed client-to-object-storage uploads (Phase 6).                  | Very Low.                                               |
| **XSS in Web Preview / Approval Page**       | Tampering               | High         | Medium     | React automatic escaping, strict Content-Security-Policy (CSP), zero `dangerouslySetInnerHTML`.                                                                             | Very Low.                                               |
| **SQL Injection**                            | Tampering               | High         | Low        | Parameterized queries via Prisma ORM; Zod input validation.                                                                                                                 | Very Low.                                               |
| **Malicious File Uploads (Phase 6)**         | Tampering / DoS         | High         | Medium     | Magic-byte MIME verification, strict size limits, randomized storage keys, optional ClamAV/scanner hook, never served inline from app origin.                               | Low.                                                    |
| **Dependency / Supply Chain Compromise**     | Elevation               | High         | Medium     | `npm audit` / Dependabot, lockfile pinning, GitHub Actions CI gates, secret scanning (Gitleaks/GitHub Secret Scanning).                                                     | Low.                                                    |

---

## 2. Key Management & Rotation

- Master encryption key (`TOKEN_ENCRYPTION_KEY`, 32-byte base64) stored in environment/secret manager outside Git.
- `encrypted_credentials.key_version` supports zero-downtime key rotation: new writes use the latest key version; reads decrypt using `key_version` and can be lazily re-encrypted.
