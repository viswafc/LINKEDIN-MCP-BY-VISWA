import { createHash } from "node:crypto";
import type { PostVisibility } from "@linkedin-mcp/shared";

export interface CanonicalMediaItem {
  mediaAssetId: string;
  altText?: string | null;
}

export interface CanonicalPublicationIntent {
  canonicalizationVersion: "1.0";
  operation: "PUBLISH_PERSONAL_TEXT_POST" | "SCHEDULE_PERSONAL_POST";
  ownerUserId: string;
  linkedAccountId: string;
  providerAuthorUrn: string;
  draftId: string;
  draftVersionId: string;
  text: string;
  visibility: PostVisibility;
  feedDistribution: "MAIN_FEED";
  mediaAssetId?: string | null;
  mediaAttachments?: CanonicalMediaItem[];
  intendedScheduledForUtc?: string | null;
  intendedTimezone?: string | null;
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

export function computeContentHash(
  text: string,
  visibility: PostVisibility,
  mediaOrId?: string | null | CanonicalMediaItem[],
): string {
  const attachments: CanonicalMediaItem[] = Array.isArray(mediaOrId)
    ? mediaOrId
    : mediaOrId
      ? [{ mediaAssetId: mediaOrId }]
      : [];

  let payload: Record<string, unknown>;
  if (attachments.length === 0) {
    payload = { text, visibility };
  } else if (attachments.length === 1 && !attachments[0]!.altText) {
    payload = { text, visibility, mediaAssetId: attachments[0]!.mediaAssetId };
  } else {
    payload = {
      text,
      visibility,
      mediaAttachments: attachments.map((item) => ({
        mediaAssetId: item.mediaAssetId,
        altText: item.altText ?? null,
      })),
    };
  }

  return createHash("sha256").update(deterministicStringify(payload)).digest("hex");
}

export function buildCanonicalIntent(params: {
  ownerUserId: string;
  linkedAccountId: string;
  providerSubject: string;
  draftId: string;
  draftVersionId: string;
  text: string;
  visibility: PostVisibility;
  mediaAssetId?: string | null;
  mediaAttachments?: CanonicalMediaItem[];
  intendedScheduledForUtc?: string | null;
  intendedTimezone?: string | null;
}): CanonicalPublicationIntent {
  const isScheduled = Boolean(params.intendedScheduledForUtc);
  const attachments =
    params.mediaAttachments && params.mediaAttachments.length > 0
      ? params.mediaAttachments
      : params.mediaAssetId
        ? [{ mediaAssetId: params.mediaAssetId }]
        : [];
  return {
    canonicalizationVersion: "1.0",
    operation: isScheduled ? "SCHEDULE_PERSONAL_POST" : "PUBLISH_PERSONAL_TEXT_POST",
    ownerUserId: params.ownerUserId,
    linkedAccountId: params.linkedAccountId,
    providerAuthorUrn: toPersonAuthorUrn(params.providerSubject),
    draftId: params.draftId,
    draftVersionId: params.draftVersionId,
    text: params.text,
    visibility: params.visibility,
    feedDistribution: "MAIN_FEED",
    ...(attachments.length === 1 && attachments[0]
      ? { mediaAssetId: attachments[0].mediaAssetId }
      : {}),
    ...(attachments.length > 0 ? { mediaAttachments: attachments } : {}),
    ...(params.intendedScheduledForUtc
      ? { intendedScheduledForUtc: params.intendedScheduledForUtc }
      : {}),
    ...(params.intendedTimezone ? { intendedTimezone: params.intendedTimezone } : {}),
  };
}

export function computeIntentHash(intent: CanonicalPublicationIntent): string {
  return createHash("sha256").update(deterministicStringify(intent)).digest("hex");
}
