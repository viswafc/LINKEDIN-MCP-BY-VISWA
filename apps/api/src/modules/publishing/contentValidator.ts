import {
  LINKEDIN_POST_MAX_LENGTH,
  type ContentValidationResult,
  type PostVisibility,
} from "@linkedin-mcp/shared";
import type { CredentialStatus, LinkedAccountStatus } from "@prisma/client";

export interface AccountReadinessInput {
  status: LinkedAccountStatus;
  grantedScopes: string[];
  tokenExpiresAt: Date | null;
  credentialStatus: CredentialStatus | null;
}

export function countLinkedInCharacters(text: string): number {
  return Array.from(text).length;
}

export function validatePostContent(params: {
  text: string;
  visibility: PostVisibility;
  account: AccountReadinessInput;
}): ContentValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const characterCount = countLinkedInCharacters(params.text);

  if (params.text.trim().length === 0) {
    errors.push("Post text cannot be empty or whitespace-only.");
  }

  if (characterCount > LINKEDIN_POST_MAX_LENGTH) {
    errors.push(
      `Post exceeds LinkedIn maximum length of ${LINKEDIN_POST_MAX_LENGTH} characters (got ${characterCount}).`,
    );
  }

  if (params.visibility !== "PUBLIC" && params.visibility !== "CONNECTIONS") {
    errors.push("Unsupported visibility setting.");
  }

  const missingPermissions: string[] = [];
  if (!params.account.grantedScopes.includes("w_member_social")) {
    missingPermissions.push("w_member_social");
  }

  const now = new Date();
  const tokenExpired =
    params.account.tokenExpiresAt !== null && params.account.tokenExpiresAt <= now;
  const accountConnected =
    params.account.status === "CONNECTED" &&
    params.account.credentialStatus === "ACTIVE" &&
    !tokenExpired;

  if (!accountConnected) {
    warnings.push(
      tokenExpired
        ? "LinkedIn access token has expired. Reauthorization is required before publishing."
        : "LinkedIn account is not actively connected for publishing.",
    );
  }

  if (missingPermissions.length > 0) {
    warnings.push(`Missing required LinkedIn permission(s): ${missingPermissions.join(", ")}.`);
  }

  return {
    valid: errors.length === 0,
    characterCount,
    maxCharacters: LINKEDIN_POST_MAX_LENGTH,
    errors,
    warnings,
    accountReady: accountConnected && missingPermissions.length === 0,
    missingPermissions,
  };
}
