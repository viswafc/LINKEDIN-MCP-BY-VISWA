import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { AppError } from "../core/errors.js";

export interface EncryptedPayload {
  ciphertext: Buffer;
  iv: Buffer;
  tag: Buffer;
  keyVersion: number;
}

export interface CredentialVault {
  readonly currentKeyVersion: number;
  encrypt(plaintext: string, aadContext: string): EncryptedPayload;
  decrypt(payload: EncryptedPayload, aadContext: string): string;
}

function decodeKey(base64Key: string): Buffer {
  const buf = Buffer.from(base64Key, "base64");
  if (buf.length !== 32) {
    throw new AppError({
      statusCode: 500,
      code: "CONFIGURATION_UNAVAILABLE",
      message: "Credential encryption key must decode to exactly 32 bytes (AES-256)",
    });
  }
  return buf;
}

export function createCredentialVault(options: {
  keyBase64: string | undefined;
  keyVersion: number;
  previousKeys?: Record<number, string>;
}): CredentialVault {
  const keyring = new Map<number, Buffer>();
  if (options.keyBase64) {
    keyring.set(options.keyVersion, decodeKey(options.keyBase64));
  }
  if (options.previousKeys) {
    for (const [ver, b64] of Object.entries(options.previousKeys)) {
      keyring.set(Number(ver), decodeKey(b64));
    }
  }

  return {
    currentKeyVersion: options.keyVersion,

    encrypt(plaintext: string, aadContext: string): EncryptedPayload {
      const key = keyring.get(options.keyVersion);
      if (!key) {
        throw new AppError({
          statusCode: 503,
          code: "CONFIGURATION_UNAVAILABLE",
          message: "Credential encryption key is not configured",
        });
      }

      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
      cipher.setAAD(Buffer.from(aadContext, "utf8"));
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();

      return {
        ciphertext,
        iv,
        tag,
        keyVersion: options.keyVersion,
      };
    },

    decrypt(payload: EncryptedPayload, aadContext: string): string {
      const key = keyring.get(payload.keyVersion);
      if (!key) {
        throw new AppError({
          statusCode: 500,
          code: "CONFIGURATION_UNAVAILABLE",
          message: "Credential encryption key version is unavailable",
        });
      }

      try {
        const decipher = createDecipheriv("aes-256-gcm", key, payload.iv, {
          authTagLength: 16,
        });
        decipher.setAAD(Buffer.from(aadContext, "utf8"));
        decipher.setAuthTag(payload.tag);
        const decrypted = Buffer.concat([decipher.update(payload.ciphertext), decipher.final()]);
        return decrypted.toString("utf8");
      } catch {
        throw new AppError({
          statusCode: 500,
          code: "INTERNAL_ERROR",
          message: "Credential decryption or integrity verification failed",
        });
      }
    },
  };
}
