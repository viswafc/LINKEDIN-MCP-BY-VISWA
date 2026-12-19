import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.js";
import { AccountPage } from "../src/pages/AccountPage.js";
import { CalendarAndMediaPage } from "../src/pages/CalendarAndMediaPage.js";
import { IntegrationsPage } from "../src/pages/IntegrationsPage.js";

describe("Phase 5/6 Integrations, Calendar, Account Deletion & Theme UI", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.documentElement.classList.remove("dark");
    window.history.pushState({}, "", "/");
  });

  it("toggles light/dark theme in AppLayout and navigates public tabs in App", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              tagline: "Connect once.",
              version: "0.6.0",
              phase: "Phase 6",
              environment: "test",
              capabilities: {
                implemented: ["rest-health-liveness"],
                linkedinIntegration: {
                  available: false,
                  oauthConfigured: false,
                  message: "Phase 3 pending",
                },
              },
              mcp: { enabled: true, transport: "streamable-http", mode: "authenticated-oauth21" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/health/ready")) {
          return new Response(
            JSON.stringify({
              status: "ok",
              checks: { database: "up" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/auth/me")) {
          return new Response(JSON.stringify({ error: { message: "No session" } }), {
            status: 401,
          });
        }
        if (url.includes("/api/v1/system/integrations")) {
          return new Response(
            JSON.stringify({
              clientId: "cursor",
              platform: "Cursor",
              targetFile: ".cursor/mcp.json",
              remoteHttpsRequired: false,
              troubleshooting: ["Check readiness"],
              configSnippet: { mcpServers: {} },
              mcpEndpoint: "http://127.0.0.1:3000/mcp",
              oauthIssuer: "http://127.0.0.1:3000",
              protectedResourceMetadata:
                "http://127.0.0.1:3000/.well-known/oauth-protected-resource/mcp",
              authorizationServerMetadata:
                "http://127.0.0.1:3000/.well-known/oauth-authorization-server",
              openApiSpecUrl: "http://127.0.0.1:3000/api/v1/openapi.json",
              platforms: [],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<App />);
    const toggle = screen.getByRole("button", { name: /Dark Mode|Light Mode/i });
    expect(toggle).toHaveTextContent("Dark Mode");
    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(toggle).toHaveTextContent("Light Mode");

    fireEvent.click(screen.getByRole("link", { name: "AI Integrations" }));
    await waitFor(() => {
      expect(screen.getByText(/AI Platform Integrations/i)).toBeInTheDocument();
    });
  });

  it("loads integrations catalog, generates snippets, copies JSON, and handles errors", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/system/integrations/config")) {
          const isClaude = url.includes("client=claude");
          return new Response(
            JSON.stringify({
              clientId: isClaude ? "claude" : "vscode",
              platform: isClaude ? "Claude" : "VS Code",
              targetFile: isClaude ? "Claude Web Connectors" : ".vscode/mcp.json",
              remoteHttpsRequired: isClaude,
              troubleshooting: ["Verify health/ready HTTP 200"],
              configSnippet: { servers: { "linkedin-mcp-by-viswa": { type: "http" } } },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            mcpEndpoint: "http://127.0.0.1:3000/mcp",
            oauthIssuer: "http://127.0.0.1:3000",
            protectedResourceMetadata:
              "http://127.0.0.1:3000/.well-known/oauth-protected-resource/mcp",
            authorizationServerMetadata:
              "http://127.0.0.1:3000/.well-known/oauth-authorization-server",
            openApiSpecUrl: "http://127.0.0.1:3000/api/v1/openapi.json",
            platforms: [
              {
                id: "vscode",
                platform: "VS Code",
                surface: ".vscode/mcp.json",
                transport: "streamable-http",
                authMethod: "OAuth 2.1",
                localSupported: true,
                remoteHttpsRequired: false,
                accountTierNote: "Local ready",
                verificationStatus: "VERIFIED_LOCAL_PROTOCOL",
                knownRestrictions: [],
                configExample: {},
              },
              {
                id: "claude",
                platform: "Claude",
                surface: "Remote Connector",
                transport: "streamable-http",
                authMethod: "OAuth 2.1",
                localSupported: false,
                remoteHttpsRequired: true,
                accountTierNote: "Requires public HTTPS",
                verificationStatus: "DOCUMENTED_PENDING_PUBLIC_DEPLOY",
                knownRestrictions: [],
                configExample: {},
              },
            ],
          }),
          { status: 200 },
        );
      }),
    );

    render(<IntegrationsPage />);
    await waitFor(() => {
      expect(screen.getByText(/Troubleshooting Checklist/i)).toBeInTheDocument();
    });
    fireEvent.change(screen.getByLabelText(/Target AI Client/i), { target: { value: "claude" } });
    fireEvent.change(screen.getByLabelText(/Server Base URL Override/i), {
      target: { value: "https://mcp.example.com" },
    });
    await waitFor(() => {
      expect(screen.getByText("Public HTTPS Required")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Copied" })).toBeInTheDocument();
    });
  });

  it("supports integrations error handling cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({}), { status: 500 })),
    );
    render(<IntegrationsPage />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/HTTP 500/i);
    });
  });

  it("supports scheduling queue views, approve+schedule, reschedule modal, cancel, and mocked media upload", async () => {
    const accountId = "44444444-4444-4444-8444-444444444444";
    const draftId = "11111111-1111-4111-8111-111111111111";
    const versionId = "22222222-2222-4222-8222-222222222222";
    const approvalId = "33333333-3333-4333-8333-333333333333";
    const scheduleId = "55555555-5555-4555-8555-555555555555";
    const mediaId = "66666666-6666-4666-8666-666666666666";

    let scheduled = false;
    let cancelled = false;
    let rescheduled = false;
    let hasMedia = false;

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
                  email: null,
                  avatarUrl: null,
                  grantedScopes: ["openid", "w_member_social"],
                  status: "CONNECTED",
                  tokenExpiresAt: null,
                  lastValidatedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/drafts?") || url.endsWith("/api/v1/drafts")) {
          return new Response(
            JSON.stringify({
              drafts: [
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
                    text: "Scheduled UI post",
                    visibility: "PUBLIC",
                    contentHash: "a".repeat(64),
                    createdByUserId: "u1",
                    createdAt: new Date().toISOString(),
                  },
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  archivedAt: null,
                },
              ],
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
                approvedOperation: "SCHEDULE_PERSONAL_POST",
                approvedVisibility: "PUBLIC",
                status: "PENDING",
                approvedAt: new Date().toISOString(),
                expiresAt: new Date(Date.now() + 7200_000).toISOString(),
                consumedAt: null,
                revokedAt: null,
              },
            }),
            { status: 201 },
          );
        }
        if (url.endsWith("/api/v1/schedules") && init?.method === "POST") {
          scheduled = true;
          return new Response(
            JSON.stringify({
              schedule: {
                id: scheduleId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                draftId,
                draftVersionId: versionId,
                approvalId,
                scheduledForUtc: new Date(Date.now() + 3600_000).toISOString(),
                timezone: "UTC",
                status: "SCHEDULED",
                publicationId: null,
                lastErrorMessage: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                cancelledAt: null,
              },
            }),
            { status: 201 },
          );
        }
        if (url.endsWith(`/api/v1/schedules/${scheduleId}`) && init?.method === "PATCH") {
          rescheduled = true;
          return new Response(
            JSON.stringify({
              schedule: {
                id: scheduleId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                draftId,
                draftVersionId: versionId,
                approvalId,
                scheduledForUtc: new Date(Date.now() + 7200_000).toISOString(),
                timezone: "America/New_York",
                status: "SCHEDULED",
                publicationId: null,
                lastErrorMessage: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                cancelledAt: null,
              },
            }),
            { status: 200 },
          );
        }
        if (url.endsWith(`/api/v1/schedules/${scheduleId}/cancel`) && init?.method === "POST") {
          cancelled = true;
          return new Response(
            JSON.stringify({
              schedule: {
                id: scheduleId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                draftId,
                draftVersionId: versionId,
                approvalId,
                scheduledForUtc: new Date(Date.now() + 3600_000).toISOString(),
                timezone: "UTC",
                status: "CANCELLED",
                publicationId: null,
                lastErrorMessage: null,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                cancelledAt: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/schedules/calendar")) {
          return new Response(
            JSON.stringify({
              publishedCount: 0,
              schedules: scheduled
                ? [
                    {
                      id: scheduleId,
                      ownerUserId: "u1",
                      linkedAccountId: accountId,
                      draftId,
                      draftVersionId: versionId,
                      approvalId,
                      scheduledForUtc: new Date(Date.now() + 3600_000).toISOString(),
                      timezone: rescheduled ? "America/New_York" : "UTC",
                      status: cancelled ? "CANCELLED" : "SCHEDULED",
                      publicationId: null,
                      lastErrorMessage: cancelled ? "Cancelled by user" : null,
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                      cancelledAt: cancelled ? new Date().toISOString() : null,
                    },
                  ]
                : [],
            }),
            { status: 200 },
          );
        }
        if (url.endsWith("/api/v1/media/initialize") && init?.method === "POST") {
          hasMedia = true;
          return new Response(
            JSON.stringify({
              uploadUrl: "https://mock.upload/1",
              asset: {
                id: mediaId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                mediaType: "IMAGE",
                mimeType: "image/png",
                fileName: "preview.png",
                fileSizeBytes: 128,
                sha256: "a".repeat(64),
                providerAssetUrn: "urn:li:image:mock-1",
                status: "INITIALIZED",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            }),
            { status: 201 },
          );
        }
        if (url.endsWith(`/api/v1/media/${mediaId}/complete`) && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              asset: {
                id: mediaId,
                ownerUserId: "u1",
                linkedAccountId: accountId,
                mediaType: "IMAGE",
                mimeType: "image/png",
                fileName: "preview.png",
                fileSizeBytes: 128,
                sha256: "a".repeat(64),
                providerAssetUrn: "urn:li:image:mock-1",
                status: "READY",
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/media")) {
          return new Response(
            JSON.stringify({
              media: hasMedia
                ? [
                    {
                      id: mediaId,
                      ownerUserId: "u1",
                      linkedAccountId: accountId,
                      mediaType: "IMAGE",
                      mimeType: "image/png",
                      fileName: "preview.png",
                      fileSizeBytes: 128,
                      sha256: "a".repeat(64),
                      providerAssetUrn: "urn:li:image:mock-1",
                      status: "READY",
                      createdAt: new Date().toISOString(),
                      updatedAt: new Date().toISOString(),
                    },
                  ]
                : [],
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<CalendarAndMediaPage csrfToken="csrf-ui-test" />);
    await waitFor(() => {
      expect(screen.getByText(/No scheduled publications in this window/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /30-Day Month View/i }));
    expect(screen.getByText(/Next 30 Days/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Approve & Schedule Post/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Schedule/i }));

    await waitFor(() => {
      expect(screen.getByText(/SCHEDULED/)).toBeInTheDocument();
    });

    // Reschedule modal
    fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
    fireEvent.change(screen.getByLabelText("New timezone"), {
      target: { value: "America/New_York" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Approve & Reschedule/i }));
    await waitFor(() => {
      expect(screen.getByText(/Rescheduled with fresh human approval/i)).toBeInTheDocument();
    });

    // Cancel confirm
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Cancel/i }));
    await waitFor(() => {
      expect(screen.getByText(/Cancelled by user/)).toBeInTheDocument();
    });

    // Media registration flow
    const fileInput = screen.getByLabelText(/Select Local File/i) as HTMLInputElement;
    const mockFile = new File(["mock-png-bytes"], "preview.png", { type: "image/png" });
    Object.defineProperty(mockFile, "arrayBuffer", {
      value: async () => new Uint8Array([1, 2, 3, 4]).buffer,
    });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });
    fireEvent.click(screen.getByRole("button", { name: /Register Media Asset/i }));

    await waitFor(() => {
      expect(screen.getByText("preview.png")).toBeInTheDocument();
    });
  });

  it("supports account deletion confirmation and error handling in AccountPage", async () => {
    const onLoggedOut = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(JSON.stringify({ accounts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/oauth/grants")) {
          return new Response(JSON.stringify({ grants: [] }), { status: 200 });
        }
        if (url.endsWith("/api/v1/auth/account") && init?.method === "DELETE") {
          const parsed = JSON.parse(String(init.body)) as { password: string };
          if (parsed.password === "bad-pass") {
            return new Response(
              JSON.stringify({ error: { message: "Password confirmation failed" } }),
              { status: 401 },
            );
          }
          return new Response(JSON.stringify({ status: "deleted" }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(
      <AccountPage
        user={{
          id: "u-del",
          email: "del@example.com",
          displayName: "Delete User",
          emailVerified: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-del"
        oauthConfigured={false}
        onLoggedOut={onLoggedOut}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Delete Local Account/i }));
    const pwInput = screen.getByLabelText(/Confirm password to delete account/i);
    fireEvent.change(pwInput, { target: { value: "bad-pass" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Permanent Deletion/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Password confirmation failed");
    });

    fireEvent.change(pwInput, { target: { value: "good-password-123" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Permanent Deletion/i }));

    await waitFor(() => {
      expect(onLoggedOut).toHaveBeenCalledTimes(1);
    });
  });

  it("handles schedule, reschedule, cancel, and media API error states gracefully in CalendarAndMediaPage", async () => {
    const accountId = "44444444-4444-4444-8444-444444444444";
    const draftId = "11111111-1111-4111-8111-111111111111";
    const versionId = "22222222-2222-4222-8222-222222222222";
    const scheduleId = "55555555-5555-4555-8555-555555555555";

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
                  providerSubject: "sub-err",
                  displayName: null,
                  email: null,
                  avatarUrl: null,
                  grantedScopes: ["openid", "w_member_social"],
                  status: "CONNECTED",
                  tokenExpiresAt: null,
                  lastValidatedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/drafts") && !url.includes("/approvals")) {
          return new Response(
            JSON.stringify({
              drafts: [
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
                    text: "Err draft",
                    visibility: "PUBLIC",
                    contentHash: "a".repeat(64),
                    createdByUserId: "u1",
                    createdAt: new Date().toISOString(),
                  },
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  archivedAt: null,
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/schedules/calendar")) {
          return new Response(
            JSON.stringify({
              publishedCount: 0,
              schedules: [
                {
                  id: scheduleId,
                  ownerUserId: "u1",
                  linkedAccountId: accountId,
                  draftId,
                  draftVersionId: versionId,
                  approvalId: "33333333-3333-4333-8333-333333333333",
                  scheduledForUtc: new Date(Date.now() + 3600_000).toISOString(),
                  timezone: "UTC",
                  status: "SCHEDULED",
                  publicationId: null,
                  lastErrorMessage: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                  cancelledAt: null,
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.endsWith("/api/v1/media") && !init?.method) {
          return new Response(JSON.stringify({ media: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ error: { message: "Simulated API failure" } }), {
          status: 400,
        });
      }),
    );

    render(<CalendarAndMediaPage csrfToken="csrf-err" />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Reschedule" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Approve & Schedule Post/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm & Schedule/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated API failure");
    });

    fireEvent.click(screen.getByRole("button", { name: "Reschedule" }));
    fireEvent.click(screen.getByRole("button", { name: /Approve & Reschedule/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated API failure");
    });
    const dialogCancelButtons = screen.getAllByRole("button", { name: "Cancel" });
    fireEvent.click(dialogCancelButtons[dialogCancelButtons.length - 1]!);

    const fileInput = screen.getByLabelText(/Select Local File/i) as HTMLInputElement;
    const mockFile = new File(["bytes"], "fail.png", { type: "image/png" });
    Object.defineProperty(mockFile, "arrayBuffer", {
      value: async () => new Uint8Array([1, 2]).buffer,
    });
    fireEvent.change(fileInput, { target: { files: [mockFile] } });
    fireEvent.click(screen.getByRole("button", { name: /Register Media Asset/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated API failure");
    });

    // Close open Schedule dialog first, then test cancelSchedule API error + selectors
    const openDialogCancels = screen.getAllByRole("button", { name: "Cancel" });
    fireEvent.click(openDialogCancels[openDialogCancels.length - 1]!);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm Cancel/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Simulated API failure");
    });

    fireEvent.click(screen.getByRole("button", { name: /30-Day Month View/i }));
    fireEvent.click(screen.getByRole("button", { name: /7-Day Week View/i }));
    fireEvent.change(screen.getByLabelText(/Media Type/i), { target: { value: "VIDEO" } });
    fireEvent.change(screen.getByLabelText(/Draft to Schedule/i), { target: { value: draftId } });
    fireEvent.change(screen.getByLabelText(/IANA Timezone/i), { target: { value: "UTC" } });
  });

  it("renders signed-in Calendar & Media tab directly via App navigation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              tagline: "Connect once.",
              version: "0.6.0",
              phase: "Phase 6",
              environment: "test",
              capabilities: {
                implemented: ["rest-health-liveness"],
                linkedinIntegration: {
                  available: false,
                  oauthConfigured: true,
                  message: "Phase 3 pending",
                },
              },
              mcp: { enabled: true, transport: "streamable-http", mode: "authenticated-oauth21" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/health/ready")) {
          return new Response(
            JSON.stringify({
              status: "ok",
              checks: { database: "up" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/auth/me")) {
          return new Response(
            JSON.stringify({
              user: {
                id: "11111111-1111-4111-8111-111111111111",
                email: "signed@example.com",
                displayName: "Signed User",
                emailVerified: true,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
              },
              csrfToken: "csrf-app",
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/schedules/calendar")) {
          return new Response(JSON.stringify({ schedules: [], publishedCount: 0 }), {
            status: 200,
          });
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(JSON.stringify({ accounts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/drafts")) {
          return new Response(JSON.stringify({ drafts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/media")) {
          return new Response(JSON.stringify({ media: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Calendar & Media/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Calendar & Media/i }));
    await waitFor(() => {
      expect(screen.getByText(/Persistent Scheduling Calendar/i)).toBeInTheDocument();
    });
  });
});
