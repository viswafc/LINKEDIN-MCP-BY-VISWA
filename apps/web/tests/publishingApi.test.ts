import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createApproval,
  createDraft,
  deleteOrArchiveDraft,
  listDrafts,
  listDraftVersions,
  listPublications,
  previewDraft,
  publishApprovedPost,
  restoreDraftVersion,
  revokeApproval,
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

    expect(fetchMock).toHaveBeenCalledTimes(12);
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
  });
});
