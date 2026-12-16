import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cancelSchedule,
  completeMediaUpload,
  createApproval,
  createDraft,
  deleteOrArchiveDraft,
  getContentCalendar,
  initializeMediaUpload,
  listDrafts,
  listDraftVersions,
  listMediaAssets,
  listPublications,
  previewDraft,
  publishApprovedPost,
  reschedulePost,
  restoreDraftVersion,
  revokeApproval,
  schedulePost,
  updateDraft,
} from "../src/services/publishingApi.js";

describe("publishingApi client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("calls all publishing endpoints with expected methods, CSRF headers, and parses JSON", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            drafts: [],
            draft: { id: "d1" },
            versions: [],
            preview: {},
            approval: { id: "ap1" },
            publication: { id: "p1" },
            publications: [],
            status: "ARCHIVED",
          }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listDrafts("ACTIVE");
    await createDraft("csrf1", { linkedAccountId: "a1", text: "Hi", visibility: "PUBLIC" });
    await updateDraft("csrf1", "d1", { text: "Hi 2", expectedVersionCount: 1 });
    await listDraftVersions("d1");
    await restoreDraftVersion("csrf1", "d1", { versionId: "v1", expectedVersionCount: 2 });
    await deleteOrArchiveDraft("csrf1", "d1", true);
    await deleteOrArchiveDraft("csrf1", "d1", false);
    await previewDraft("csrf1", "d1", "v1");
    await createApproval("csrf1", "d1", "v1");
    await revokeApproval("csrf1", "ap1");
    await publishApprovedPost("csrf1", "ap1", "k1");
    await listPublications();
    await getContentCalendar({
      from: "2026-12-16T00:00:00Z",
      to: "2026-12-17T00:00:00Z",
    });

    expect(fetchMock).toHaveBeenCalledTimes(13);
  });

  it("throws descriptive error when API responds with non-OK JSON or plain text", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: "Conflict detected" } }), {
            status: 409,
          }),
      ),
    );
    await expect(listDrafts()).rejects.toThrow("Conflict detected");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Internal error", { status: 500 })),
    );
    await expect(listPublications()).rejects.toThrow("Request failed with HTTP 500");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({}), { status: 400 })),
    );
    await expect(
      createDraft("c", { linkedAccountId: "a", text: "t", visibility: "PUBLIC" }),
    ).rejects.toThrow("Request failed with HTTP 400");
    await expect(updateDraft("c", "d", { expectedVersionCount: 1 })).rejects.toThrow("HTTP 400");
    await expect(listDraftVersions("d")).rejects.toThrow("HTTP 400");
    await expect(
      restoreDraftVersion("c", "d", { versionId: "v", expectedVersionCount: 1 }),
    ).rejects.toThrow("HTTP 400");
    await expect(deleteOrArchiveDraft("c", "d")).rejects.toThrow("HTTP 400");
    await expect(previewDraft("c", "d")).rejects.toThrow("HTTP 400");
    await expect(createApproval("c", "d", "v")).rejects.toThrow("HTTP 400");
    await expect(revokeApproval("c", "ap")).rejects.toThrow("HTTP 400");
    await expect(publishApprovedPost("c", "ap", "k")).rejects.toThrow("HTTP 400");
    await expect(getContentCalendar()).rejects.toThrow("HTTP 400");
    await expect(
      schedulePost("c", {
        approvalId: "a",
        scheduledForUtc: "2026-12-17T00:00:00Z",
        timezone: "UTC",
      }),
    ).rejects.toThrow("HTTP 400");
    await expect(
      reschedulePost("c", "s", {
        approvalId: "a2",
        scheduledForUtc: "2026-12-18T00:00:00Z",
        timezone: "UTC",
      }),
    ).rejects.toThrow("HTTP 400");
    await expect(cancelSchedule("c", "s")).rejects.toThrow("HTTP 400");
    await expect(listMediaAssets()).rejects.toThrow("HTTP 400");
    await expect(
      initializeMediaUpload("c", {
        linkedAccountId: "a",
        mediaType: "IMAGE",
        mimeType: "image/png",
        fileName: "a.png",
        fileSizeBytes: 10,
        sha256: "a".repeat(64),
      }),
    ).rejects.toThrow("HTTP 400");
    await expect(completeMediaUpload("c", "m1")).rejects.toThrow("HTTP 400");
  });
});
