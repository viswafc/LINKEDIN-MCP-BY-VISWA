# 21 — Phase 2 Architecture Decision Records

| ADR         | Decision                                                               | Rationale                                                                                                  |
| ----------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **ADR-201** | **Argon2id (`@node-rs/argon2`) for Password Hashing**                  | OWASP-recommended memory-hard hashing with prebuilt N-API binaries on Windows & Linux.                     |
| **ADR-202** | **Server-Side PostgreSQL Sessions + `x-csrf-token`**                   | Supports instant logout/logout-all revocation and avoids storing long-lived auth tokens in `localStorage`. |
| **ADR-203** | **Node `node:crypto` AES-256-GCM Credential Vault with AAD**           | Zero external KMS cost for MVP while binding ciphertext integrity to `userId:accountId:keyVersion`.        |
| **ADR-204** | **`jose` HS256 JWT + PostgreSQL `AuthorizationGrant` for OAuth 2.1**   | Standards-compliant `iss`/`aud`/`exp` verification paired with instant server-side grant revocation.       |
| **ADR-205** | **Strict Account Ownership (`@@unique([provider, providerSubject])`)** | Prevents silent LinkedIn account reassignment between unrelated application users.                         |
