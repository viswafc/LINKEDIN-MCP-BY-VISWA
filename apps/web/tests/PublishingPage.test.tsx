import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PublishingPage } from "../src/pages/PublishingPage.js";

describe("PublishingPage UI", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("supports draft creation, exact preview, explicit approval dialog, and publication history", async () => {
    const draftId = "11111111-1111-4111-8111-111111111111";
    const versionId = "22222222-2222-4222-8222-222222222222";
    const approvalId = "33333333-3333-4333-8333-333333333333";
    const accountId = "44444444-4444-4444-8444-444444444444";

    let savedDraft = false;
    let published = false;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(
            JSON.stringify({
              accounts: [
                {
                  id: accountId,
                  provider: "linkedin",
                  providerSubject: "sub-ui",
                  displayName: "Viswa UI",
                  email: "ui@example.com",
                  avatarUrl: null,
                  grantedScopes: ["openid", "w_member_social"],
                  status: "CONNECTED",
                  tokenExpiresAt: new Date(Date.now() + 86400_000).toISOString(),
                  lastValidatedAt: new Date().toISOString(),
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.endsWith("/api/v1/drafts") && init?.method === "POST") {
          savedDraft = true;
          return new Response(
            JSON.stringify({
              draft: {
                id: draftId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                currentVersionId: versionId,
                versionCount: 1,
                status: "ACTIVE",
                currentVersion: {
                  id: versionId,
                  draftId,
                  versionNumber: 1,
                  text: "Hello from Phase 3 UI!",
                  visibility: "PUBLIC",
                  contentHash: "a".repeat(64),
                  createdByUserId: "u1",
                  createdAt: new Date().toISOString(),
                },
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                archivedAt: null,
              },
            }),
            { status: 201 },
          );
        }
        if (url.includes("/versions")) {
          return new Response(
            JSON.stringify({
              versions: [
                {
                  id: versionId,
                  draftId,
                  versionNumber: 1,
                  text: "Hello from Phase 3 UI!",
                  visibility: "PUBLIC",
                  contentHash: "a".repeat(64),
                  createdByUserId: "u1",
                  createdAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/preview")) {
          return new Response(
            JSON.stringify({
              preview: {
                draftId,
                draftVersionId: versionId,
                versionNumber: 1,
                text: "Hello from Phase 3 UI!",
                visibility: "PUBLIC",
                characterCount: 23,
                contentHash: "a".repeat(64),
                destinationAccount: {
                  id: accountId,
                  displayName: "Viswa UI",
                  status: "CONNECTED",
                  grantedScopes: ["openid", "w_member_social"],
                },
                requiredPermissions: ["w_member_social"],
                validation: {
                  valid: true,
                  characterCount: 23,
                  maxCharacters: 3000,
                  errors: [],
                  warnings: [],
                  accountReady: true,
                  missingPermissions: [],
                },
                published: false,
                createdAt: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes(`/api/v1/drafts/${draftId}`) && init?.method === "PATCH") {
          return new Response(
            JSON.stringify({
              draft: {
                id: draftId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                currentVersionId: versionId,
                versionCount: 2,
                status: "ACTIVE",
                currentVersion: {
                  id: versionId,
                  draftId,
                  versionNumber: 2,
                  text: "Edited Phase 3 UI!",
                  visibility: "PUBLIC",
                  contentHash: "b".repeat(64),
                  createdByUserId: "u1",
                  createdAt: new Date().toISOString(),
                },
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                archivedAt: null,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes(`/api/v1/drafts/${draftId}`) && init?.method === "DELETE") {
          savedDraft = false;
          return new Response(JSON.stringify({ status: "ARCHIVED" }), { status: 200 });
        }
        if (url.includes("/approvals/") && url.endsWith("/revoke") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              approval: {
                id: approvalId,
                status: "REVOKED",
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/approvals") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              approval: {
                id: approvalId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                draftId,
                draftVersionId: versionId,
                approvedContentHash: "a".repeat(64),
                approvedOperation: "PUBLISH_PERSONAL_TEXT_POST",
                approvedVisibility: "PUBLIC",
                status: "PENDING",
                approvedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 300_000).toISOString(),
                consumedAt: null,
                revokedAt: null,
              },
            }),
            { status: 201 },
          );
        }
        if (url.endsWith("/api/v1/publications") && init?.method === "POST") {
          published = true;
          return new Response(
            JSON.stringify({
              publication: {
                id: "55555555-5555-4555-8555-555555555555",
                ownerUserId: "u1",
                linkedAccountId: accountId,
                draftId,
                draftVersionId: versionId,
                approvalId,
                status: "PUBLISHED",
                provider: "linkedin",
                providerPostId: "urn:li:share:777",
                approvedText: "Hello from Phase 3 UI!",
                visibility: "PUBLIC",
                contentHash: "a".repeat(64),
                idempotencyKey: "k1",
                lastErrorCategory: null,
                safeErrorMessage: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                publishedAt: new Date().toISOString(),
              },
            }),
            { status: 201 },
          );
        }
        if (url.includes("/api/v1/publications")) {
          return new Response(
            JSON.stringify({
              publications: published
                ? [
                    {
                      id: "55555555-5555-4555-8555-555555555555",
                      ownerUserId: "u1",
                      linkedAccountId: accountId,
                      draftId,
                      draftVersionId: versionId,
                      approvalId,
                      status: "PUBLISHED",
                      provider: "linkedin",
                      providerPostId: "urn:li:share:777",
                      approvedText: "Hello from Phase 3 UI!",
                      visibility: "PUBLIC",
                      contentHash: "a".repeat(64),
                      idempotencyKey: "k1",
                      lastErrorCategory: null,
                      safeErrorMessage: null,
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                      publishedAt: new Date().toISOString(),
                    },
                  ]
                : [],
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            drafts: savedDraft
              ? [
                  {
                    id: draftId,
                    ownerUserId: "u1",
                    linkedAccountId: accountId,
                    currentVersionId: versionId,
                    versionCount: 1,
                    status: "ACTIVE",
                    currentVersion: {
                      id: versionId,
                      draftId,
                      versionNumber: 1,
                      text: "Hello from Phase 3 UI!",
                      visibility: "PUBLIC",
                      contentHash: "a".repeat(64),
                      createdByUserId: "u1",
                      createdAt: new Date().toISOString(),
                    },
                    createdAt: new Date().toISOString(),
                    updatedAt: new Date().toISOString(),
                    archivedAt: null,
                  },
                ]
              : [],
          }),
          { status: 200 },
        );
      }),
    );

    render(<PublishingPage csrfToken="csrf-ui" />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Post Text/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Post Text/i), {
      target: { value: "Hello from Phase 3 UI!" },
    });
    expect(screen.getByText("22 / 3000")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Saved draft version 1.");
    });

    fireEvent.click(screen.getByRole("button", { name: "Generate Exact Preview" }));
    await waitFor(() => {
      expect(screen.getByText("Unpublished Preview")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Review & Approve Publication/i }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Publish this exact post to the selected LinkedIn account",
      }),
    );

    await waitFor(() => {
      expect(screen.getAllByText(/urn:li:share:777/).length).toBeGreaterThanOrEqual(1);
    });

    // Edit existing draft -> Save Draft (v2) -> Archive -> New Draft
    fireEvent.change(screen.getByLabelText(/Post Text/i), {
      target: { value: "Edited Phase 3 UI!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Saved draft version 2.");
    });

    fireEvent.click(screen.getByRole("button", { name: "Archive" }));
    await waitFor(() => {
      expect(screen.getByText("No active drafts yet.")).toBeInTheDocument();
    });
  });

  it("shows empty account guidance when no LinkedIn account is connected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(JSON.stringify({ accounts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/publications")) {
          return new Response(JSON.stringify({ publications: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ drafts: [] }), { status: 200 });
      }),
    );

    render(<PublishingPage csrfToken="csrf-ui" />);
    await waitFor(() => {
      expect(screen.getByText("No connected account")).toBeInTheDocument();
    });
  });

  it("displays API error banner when initial load fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: { message: "Backend down" } }), { status: 503 }),
      ),
    );

    render(<PublishingPage csrfToken="csrf-ui" />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Backend down");
    });
  });
});
