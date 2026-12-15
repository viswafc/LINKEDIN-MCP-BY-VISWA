import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createCredentialVault } from "../../src/security/credentialVault.js";

describe("CredentialVault (AES-256-GCM)", () => {
  const keyV1 = randomBytes(32).toString("base64");
  const keyV2 = randomBytes(32).toString("base64");
  const aad = "user-1:acct-1:1";

  it("encrypts and decrypts tokens with unique IVs per call", () => {
    const vault = createCredentialVault({ keyBase64: keyV1, keyVersion: 1 });
    const enc1 = vault.encrypt("linkedin-access-token-secret", aad);
    const enc2 = vault.encrypt("linkedin-access-token-secret", aad);

    expect(enc1.iv.length).toBe(12);
    expect(enc1.tag.length).toBe(16);
    expect(enc1.iv.equals(enc2.iv)).toBe(false);
    expect(enc1.ciphertext.equals(enc2.ciphertext)).toBe(false);
    expect(vault.decrypt(enc1, aad)).toBe("linkedin-access-token-secret");
  });

  it("rejects ciphertext tampering, tag tampering, wrong AAD, and wrong key", () => {
    const vault = createCredentialVault({ keyBase64: keyV1, keyVersion: 1 });
    const enc = vault.encrypt("secret-token", aad);

    const tamperedCipher = Buffer.from(enc.ciphertext);
    tamperedCipher[0] = (tamperedCipher[0] ?? 0) ^ 0xff;
    expect(() => vault.decrypt({ ...enc, ciphertext: tamperedCipher }, aad)).toThrow();

    const tamperedTag = Buffer.from(enc.tag);
    tamperedTag[0] = (tamperedTag[0] ?? 0) ^ 0xff;
    expect(() => vault.decrypt({ ...enc, tag: tamperedTag }, aad)).toThrow();

    expect(() => vault.decrypt(enc, "user-2:acct-1:1")).toThrow();

    const wrongKeyVault = createCredentialVault({ keyBase64: keyV2, keyVersion: 1 });
    expect(() => wrongKeyVault.decrypt(enc, aad)).toThrow();
  });

  it("supports key rotation and rejects invalid key lengths", () => {
    const v1Vault = createCredentialVault({ keyBase64: keyV1, keyVersion: 1 });
    const oldPayload = v1Vault.encrypt("legacy-token", "u1:a1:1");

    const rotatedVault = createCredentialVault({
      keyBase64: keyV2,
      keyVersion: 2,
      previousKeys: { 1: keyV1 },
    });

    expect(rotatedVault.decrypt(oldPayload, "u1:a1:1")).toBe("legacy-token");
    const newPayload = rotatedVault.encrypt("new-token", "u1:a1:2");
    expect(newPayload.keyVersion).toBe(2);

    expect(() =>
      createCredentialVault({ keyBase64: Buffer.from("short").toString("base64"), keyVersion: 1 }),
    ).toThrow(/32 bytes/);
  });

  it("rejects encryption/decryption when key or keyVersion is unavailable", () => {
    const unconfigured = createCredentialVault({ keyBase64: undefined, keyVersion: 1 });
    expect(() => unconfigured.encrypt("tok", aad)).toThrow(/not configured/);

    const v1Vault = createCredentialVault({ keyBase64: keyV1, keyVersion: 1 });
    const encV1 = v1Vault.encrypt("tok", aad);
    const v2OnlyVault = createCredentialVault({ keyBase64: keyV2, keyVersion: 2 });
    expect(() => v2OnlyVault.decrypt(encV1, aad)).toThrow(/key version is unavailable/);
  });
});
