import type {
  ApprovalSummaryDto,
  DraftSummaryDto,
  DraftVersionDto,
  PostVisibility,
  PreviewResponseDto,
  PublicationSummaryDto,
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
  input: { linkedAccountId: string; text: string; visibility: PostVisibility },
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
): Promise<ApprovalSummaryDto> {
  const res = await fetch(`/api/v1/drafts/${draftId}/approvals`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify({ draftVersionId, confirmExactContent: true }),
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
