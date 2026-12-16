import { createHash } from "node:crypto";
import type { PostVisibility } from "@linkedin-mcp/shared";

export interface CanonicalPublicationIntent {
  canonicalizationVersion: "1.0";
  operation: "PUBLISH_PERSONAL_TEXT_POST";
  ownerUserId: string;
  linkedAccountId: string;
  providerAuthorUrn: string;
  draftId: string;
  draftVersionId: string;
  text: string;
  visibility: PostVisibility;
  feedDistribution: "MAIN_FEED";
}

export function toPersonAuthorUrn(providerSubject: string): string {
  return providerSubject.startsWith("urn:li:person:")
    ? providerSubject
    : `urn:li:person:${providerSubject}`;
}

export function deterministicStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => deterministicStringify(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${deterministicStringify(v)}`)
    .join(",")}}`;
}

export function computeContentHash(text: string, visibility: PostVisibility): string {
  return createHash("sha256").update(deterministicStringify({ text, visibility })).digest("hex");
}

export function buildCanonicalIntent(params: {
  ownerUserId: string;
  linkedAccountId: string;
  providerSubject: string;
  draftId: string;
  draftVersionId: string;
  text: string;
  visibility: PostVisibility;
}): CanonicalPublicationIntent {
  return {
    canonicalizationVersion: "1.0",
    operation: "PUBLISH_PERSONAL_TEXT_POST",
    ownerUserId: params.ownerUserId,
    linkedAccountId: params.linkedAccountId,
    providerAuthorUrn: toPersonAuthorUrn(params.providerSubject),
    draftId: params.draftId,
    draftVersionId: params.draftVersionId,
    text: params.text,
    visibility: params.visibility,
    feedDistribution: "MAIN_FEED",
  };
}

export function computeIntentHash(intent: CanonicalPublicationIntent): string {
  return createHash("sha256").update(deterministicStringify(intent)).digest("hex");
}
