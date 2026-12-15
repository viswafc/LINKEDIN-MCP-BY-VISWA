# 09 — Credential Vault

Implemented in [credentialVault.ts](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/apps/api/src/security/credentialVault.ts).

```mermaid
flowchart LR
    Plain[Plaintext LinkedIn Token] -->|AES-256-GCM + 12B random IV + AAD userId:accountId:keyVer| Cipher[(EncryptedCredential)]
    Cipher -->|Verify 16B AuthTag + AAD| Dec[Server-Only Provider Call]
```

- **Key Management:** `CREDENTIAL_ENCRYPTION_KEY` (32-byte base64) loaded from `.env` outside Git; generated locally via [scripts/generate-keys.mjs](file:///f:/FREAKY/ANTI_PROJECTS/LINKEDINMCP/LINKEDIN-MCP-BY-VISWA/scripts/generate-keys.mjs).
- **Tamper Detection:** Ciphertext, IV, auth tag, or AAD tampering fails decryption cleanly. Key rotation supported via `keyVersion` + `previousKeys`.
