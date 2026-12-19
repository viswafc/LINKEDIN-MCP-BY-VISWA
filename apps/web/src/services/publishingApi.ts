import type {
  ApprovalSummaryDto,
  DraftMediaAttachmentInput,
  DraftSummaryDto,
  DraftVersionDto,
  MediaAssetSummaryDto,
  MediaType,
  PostVisibility,
  PreviewResponseDto,
  PublicationSummaryDto,
  ScheduledPublicationSummaryDto,
} from "@linkedin-mcp/shared";

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return json.error?.message ?? `Request failed with HTTP ${res.status}`;
  } catch {
    return `Request failed with HTTP ${res.status}`;
  }
}

export async function listDrafts(status?: "ACTIVE" | "ARCHIVED"): Promise<DraftSummaryDto[]> {
  const qs = status ? `?status=${status}` : "";
  const res = await fetch(`/api/v1/drafts${qs}`, { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { drafts: DraftSummaryDto[] };
  return json.drafts;
}

export async function createDraft(
  csrfToken: string,
  input: {
    linkedAccountId: string;
    text: string;
    visibility: PostVisibility;
    mediaAssetId?: string | null;
    mediaAssetIds?: string[];
    mediaAttachments?: DraftMediaAttachmentInput[];
  },
): Promise<DraftSummaryDto> {
  const res = await fetch("/api/v1/drafts", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { draft: DraftSummaryDto };
  return json.draft;
}

export async function updateDraft(
  csrfToken: string,
  draftId: string,
  input: {
    linkedAccountId?: string;
    text?: string;
    visibility?: PostVisibility;
    mediaAssetId?: string | null;
    mediaAssetIds?: string[];
    mediaAttachments?: DraftMediaAttachmentInput[];
    expectedVersionCount: number;
  },
): Promise<DraftSummaryDto> {
  const res = await fetch(`/api/v1/drafts/${draftId}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { draft: DraftSummaryDto };
  return json.draft;
}

export async function listDraftVersions(draftId: string): Promise<DraftVersionDto[]> {
  const res = await fetch(`/api/v1/drafts/${draftId}/versions`, { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { versions: DraftVersionDto[] };
  return json.versions;
}

export async function restoreDraftVersion(
  csrfToken: string,
  draftId: string,
  input: { versionId: string; expectedVersionCount: number },
): Promise<DraftSummaryDto> {
  const res = await fetch(`/api/v1/drafts/${draftId}/restore`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { draft: DraftSummaryDto };
  return json.draft;
}

export async function deleteOrArchiveDraft(
  csrfToken: string,
  draftId: string,
  archive = false,
): Promise<{ status: "ARCHIVED" | "DELETED" }> {
  const res = await fetch(`/api/v1/drafts/${draftId}${archive ? "?archive=true" : ""}`, {
    method: "DELETE",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as { status: "ARCHIVED" | "DELETED" };
}

export async function previewDraft(
  csrfToken: string,
  draftId: string,
  versionId?: string,
): Promise<PreviewResponseDto> {
  const res = await fetch(`/api/v1/drafts/${draftId}/preview`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(versionId ? { versionId } : {}),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { preview: PreviewResponseDto };
  return json.preview;
}

export async function createApproval(
  csrfToken: string,
  draftId: string,
  draftVersionId: string,
  schedule?: { intendedScheduledForUtc: string; intendedTimezone: string },
): Promise<ApprovalSummaryDto> {
  const res = await fetch(`/api/v1/drafts/${draftId}/approvals`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify({
      draftVersionId,
      confirmExactContent: true,
      ...(schedule ? schedule : {}),
    }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { approval: ApprovalSummaryDto };
  return json.approval;
}

export async function revokeApproval(
  csrfToken: string,
  approvalId: string,
): Promise<ApprovalSummaryDto> {
  const res = await fetch(`/api/v1/approvals/${approvalId}/revoke`, {
    method: "POST",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { approval: ApprovalSummaryDto };
  return json.approval;
}

export async function publishApprovedPost(
  csrfToken: string,
  approvalId: string,
  idempotencyKey: string,
): Promise<PublicationSummaryDto> {
  const res = await fetch("/api/v1/publications", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify({ approvalId, idempotencyKey }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { publication: PublicationSummaryDto };
  return json.publication;
}

export async function listPublications(): Promise<PublicationSummaryDto[]> {
  const res = await fetch("/api/v1/publications", { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { publications: PublicationSummaryDto[] };
  return json.publications;
}

export async function getContentCalendar(options?: {
  from?: string;
  to?: string;
}): Promise<{ schedules: ScheduledPublicationSummaryDto[]; publishedCount: number }> {
  const params = new URLSearchParams();
  if (options?.from) params.set("from", options.from);
  if (options?.to) params.set("to", options.to);
  const qs = params.toString() ? `?${params.toString()}` : "";
  const res = await fetch(`/api/v1/schedules/calendar${qs}`, { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as {
    schedules: ScheduledPublicationSummaryDto[];
    publishedCount: number;
  };
}

export async function schedulePost(
  csrfToken: string,
  input: { approvalId: string; scheduledForUtc: string; timezone: string },
): Promise<ScheduledPublicationSummaryDto> {
  const res = await fetch("/api/v1/schedules", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { schedule: ScheduledPublicationSummaryDto };
  return json.schedule;
}

export async function reschedulePost(
  csrfToken: string,
  scheduleId: string,
  input: { approvalId: string; scheduledForUtc: string; timezone: string },
): Promise<ScheduledPublicationSummaryDto> {
  const res = await fetch(`/api/v1/schedules/${scheduleId}`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { schedule: ScheduledPublicationSummaryDto };
  return json.schedule;
}

export async function cancelSchedule(
  csrfToken: string,
  scheduleId: string,
): Promise<ScheduledPublicationSummaryDto> {
  const res = await fetch(`/api/v1/schedules/${scheduleId}/cancel`, {
    method: "POST",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { schedule: ScheduledPublicationSummaryDto };
  return json.schedule;
}

export async function listMediaAssets(): Promise<MediaAssetSummaryDto[]> {
  const res = await fetch("/api/v1/media", { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { media: MediaAssetSummaryDto[] };
  return json.media;
}

export async function initializeMediaUpload(
  csrfToken: string,
  input: {
    linkedAccountId: string;
    mediaType: MediaType;
    mimeType: string;
    fileName: string;
    fileSizeBytes: number;
    sha256: string;
  },
): Promise<{ asset: MediaAssetSummaryDto; uploadUrl: string }> {
  const res = await fetch("/api/v1/media/initialize", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as { asset: MediaAssetSummaryDto; uploadUrl: string };
}

export async function completeMediaUpload(
  csrfToken: string,
  mediaId: string,
): Promise<{ asset: MediaAssetSummaryDto }> {
  const res = await fetch(`/api/v1/media/${mediaId}/complete`, {
    method: "POST",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as { asset: MediaAssetSummaryDto };
}

export async function ingestMediaBatch(
  csrfToken: string,
  input: {
    linkedAccountId: string;
    items: Array<{
      fileName: string;
      mimeType: string;
      base64Data?: string;
      sourceUrl?: string;
      altText?: string | null;
      convertPdfToImages?: boolean;
    }>;
  },
): Promise<{
  assets: Array<{ asset: MediaAssetSummaryDto; altText: string | null }>;
  pdfPagesConverted: number;
}> {
  const res = await fetch("/api/v1/media/batch", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return (await res.json()) as {
    assets: Array<{ asset: MediaAssetSummaryDto; altText: string | null }>;
    pdfPagesConverted: number;
  };
}
