import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App.js";
import { AccountPage } from "../src/pages/AccountPage.js";
import { AuthPage } from "../src/pages/AuthPage.js";

describe("Authentication & Account Management UI", () => {
  it("submits login and surfaces invalid credential errors", async () => {
    const onAuthenticated = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              error: { code: "UNAUTHORIZED", message: "Invalid email or password" },
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    render(<AuthPage onAuthenticated={onAuthenticated} />);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "user@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "wrong-password-123" },
    });
    const signInButtons = screen.getAllByRole("button", { name: "Sign In" });
    fireEvent.click(signInButtons[1]!);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password");
    });
    expect(onAuthenticated).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("displays configuration unavailable state and supports disconnect confirmation", async () => {
    const onLoggedOut = vi.fn();
    let disconnected = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/linkedin/accounts/") && init?.method === "DELETE") {
          disconnected = true;
          return new Response(
            JSON.stringify({
              status: "DISCONNECTED",
              notice: "Local encrypted credentials have been deleted.",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(
            JSON.stringify({
              accounts: [
                {
                  id: "11111111-1111-4111-8111-111111111111",
                  provider: "linkedin",
                  providerSubject: "person-1",
                  displayName: "Viswa Member",
                  email: "member@example.com",
                  avatarUrl: null,
                  grantedScopes: ["openid", "w_member_social"],
                  status: disconnected ? "DISCONNECTED" : "CONNECTED",
                  tokenExpiresAt: null,
                  lastValidatedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ grants: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "user@example.com",
          displayName: "Viswa",
          emailVerified: false,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={false}
        onLoggedOut={onLoggedOut}
      />,
    );

    expect(screen.getByText("Configuration Unavailable")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Viswa Member")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Disconnect" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent(
        "Local encrypted credentials have been deleted.",
      );
    });

    vi.unstubAllGlobals();
  });

  it("supports account registration, revoking OAuth grants, and sign out", async () => {
    const onAuthenticated = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/register")) {
          return new Response(
            JSON.stringify({
              user: {
                id: "22222222-2222-4222-8222-222222222222",
                email: "new@example.com",
                displayName: "New User",
                emailVerified: false,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
              },
              csrfToken: "csrf-new",
            }),
            { status: 201, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v1/oauth/grants/") && init?.method === "DELETE") {
          return new Response(JSON.stringify({ status: "revoked" }), { status: 200 });
        }
        if (url.includes("/api/v1/auth/logout")) {
          return new Response(JSON.stringify({ status: "logged_out" }), { status: 200 });
        }
        if (url.includes("/api/v1/oauth/grants")) {
          return new Response(
            JSON.stringify({
              grants: [
                {
                  id: "33333333-3333-4333-8333-333333333333",
                  clientId: "mcp_1",
                  clientName: "Claude Desktop",
                  scopes: ["account:read"],
                  resource: "http://127.0.0.1:3000/mcp",
                  createdAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ accounts: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const { unmount } = render(<AuthPage onAuthenticated={onAuthenticated} />);
    fireEvent.click(screen.getByRole("button", { name: "Create Account" }));
    fireEvent.change(screen.getByLabelText(/Display Name/i), { target: { value: "New User" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "new@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "long-passphrase-1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Register Account" }));

    await waitFor(() => {
      expect(onAuthenticated).toHaveBeenCalledTimes(1);
    });
    unmount();

    const onLoggedOut = vi.fn();
    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "new@example.com",
          displayName: "New User",
          emailVerified: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-new"
        oauthConfigured={true}
        onLoggedOut={onLoggedOut}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Claude Desktop")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Revoke Access" }));
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));

    await waitFor(() => {
      expect(onLoggedOut).toHaveBeenCalledTimes(1);
    });

    vi.unstubAllGlobals();
  });

  it("handles account load error and REAUTHORIZATION_REQUIRED state with Sign Out All", async () => {
    const onLoggedOut = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/logout-all")) {
          return new Response(JSON.stringify({ status: "logged_out_all" }), { status: 200 });
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(
            JSON.stringify({
              accounts: [
                {
                  id: "44444444-4444-4444-8444-444444444444",
                  provider: "linkedin",
                  providerSubject: "person-exp",
                  displayName: "Expired Member",
                  email: null,
                  avatarUrl: null,
                  grantedScopes: ["openid"],
                  status: "REAUTHORIZATION_REQUIRED",
                  tokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
                  lastValidatedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ grants: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "user@example.com",
          displayName: "Viswa",
          emailVerified: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={true}
        onLoggedOut={onLoggedOut}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Expired Member")).toBeInTheDocument();
    });
    expect(screen.getByText("REAUTHORIZATION_REQUIRED")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign Out All Sessions" }));
    await waitFor(() => {
      expect(onLoggedOut).toHaveBeenCalledTimes(1);
    });

    vi.unstubAllGlobals();
  });

  it("renders App root, handles unauthenticated /me, and navigates to Sign In", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me")) {
          return new Response(JSON.stringify({ error: { message: "Unauthorized" } }), {
            status: 401,
          });
        }
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              version: "0.1.0",
              phase: "phase-2",
              linkedinIntegrationAvailable: false,
              capabilities: {
                health: true,
                mcp: true,
                authentication: true,
                linkedinOAuthConfigured: false,
                linkedinPublishing: false,
                scheduling: false,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ status: "ready", checks: { database: "up" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    await waitFor(() => {
      expect(screen.getByLabelText(/Email Address/i)).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });

  it("displays error alerts when AccountPage load or LinkedIn connect fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/linkedin/connect")) {
          return new Response(
            JSON.stringify({ error: { message: "LinkedIn OAuth is not configured" } }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ error: { message: "Backend unavailable" } }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "user@example.com",
          displayName: "Viswa",
          emailVerified: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={true}
        onLoggedOut={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Backend unavailable");
    });

    fireEvent.click(screen.getByRole("button", { name: "Connect LinkedIn" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("LinkedIn OAuth is not configured");
    });

    vi.unstubAllGlobals();
  });

  it("authenticates through App root and transitions to AccountPage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/login")) {
          return new Response(
            JSON.stringify({
              user: {
                id: "22222222-2222-4222-8222-222222222222",
                email: "restored@example.com",
                displayName: "Restored User",
                emailVerified: true,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
              },
              csrfToken: "csrf-login",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(JSON.stringify({ accounts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/oauth/grants")) {
          return new Response(JSON.stringify({ grants: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              version: "0.1.0",
              phase: "phase-2",
              linkedinIntegrationAvailable: false,
              capabilities: {
                health: true,
                mcp: true,
                authentication: true,
                linkedinIntegration: { oauthConfigured: false, publishingSupported: false },
                schedulingSupported: false,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ status: "ready", checks: { database: "up" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    render(<App />);
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "restored@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: "valid-passphrase-123" },
    });
    const signInButtons = screen.getAllByRole("button", { name: "Sign In" });
    fireEvent.click(signInButtons[1]!);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Account & Connections" })).toBeInTheDocument();
      expect(screen.getByText("Restored User")).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });

  it("surfaces disconnect and grant-revocation API errors on AccountPage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "DELETE") {
          return new Response(JSON.stringify({ error: { message: "Operation denied" } }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(
            JSON.stringify({
              accounts: [
                {
                  id: "55555555-5555-4555-8555-555555555555",
                  provider: "linkedin",
                  providerSubject: "person-err",
                  displayName: "Error Member",
                  email: "err@example.com",
                  avatarUrl: null,
                  grantedScopes: ["openid"],
                  status: "CONNECTED",
                  tokenExpiresAt: null,
                  lastValidatedAt: null,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            grants: [
              {
                id: "66666666-6666-4666-8666-666666666666",
                clientId: "mcp_err",
                clientName: "Cursor",
                scopes: ["account:read"],
                resource: "http://127.0.0.1:3000/mcp",
                createdAt: new Date().toISOString(),
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "user@example.com",
          displayName: "Viswa",
          emailVerified: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={false}
        onLoggedOut={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText("Error Member")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Revoke Access" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Operation denied");
    });

    fireEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm Disconnect" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Operation denied");
    });

    vi.unstubAllGlobals();
  });

  it("navigates across System Overview, Account & Connections, Drafts & Publishing, and Sign Out in App", async () => {
    window.history.pushState({}, "", "?linkedin=connected");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/v1/auth/me")) {
          return new Response(
            JSON.stringify({
              user: {
                id: "22222222-2222-4222-8222-222222222222",
                email: "nav@example.com",
                displayName: "Viswa Nav",
                emailVerified: true,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
              },
              csrfToken: "csrf-nav",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v1/auth/logout") && init?.method === "POST") {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (url.includes("/health/ready")) {
          return new Response(
            JSON.stringify({
              status: "ready",
              checks: { database: "up" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/system/info")) {
          return new Response(
            JSON.stringify({
              name: "LINKEDIN MCP BY VISWA",
              tagline: "Connect once.",
              version: "0.3.0",
              phase: "Phase 3",
              environment: "test",
              capabilities: {
                implemented: [],
                linkedinIntegration: {
                  available: false,
                  oauthConfigured: true,
                  message: "Configured",
                },
              },
              mcp: { enabled: true, transport: "streamable-http", mode: "local-development-only" },
              timestamp: new Date().toISOString(),
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/oauth/grants")) {
          return new Response(JSON.stringify({ grants: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/linkedin/accounts")) {
          return new Response(JSON.stringify({ accounts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/drafts")) {
          return new Response(JSON.stringify({ drafts: [] }), { status: 200 });
        }
        if (url.includes("/api/v1/publications")) {
          return new Response(JSON.stringify({ publications: [] }), { status: 200 });
        }
        return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
      }),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText(/Signed in as nav@example.com/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Drafts & Publishing" }));
    await waitFor(() => {
      expect(screen.getByText("Create LinkedIn Draft")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "System Overview" }));
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: /Your LinkedIn\. Your AI\./ }),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Account & Connections" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign Out" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign Out" }));
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "Sign In" })).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });

  it("renders Google Sign-In button on AuthPage and supports Google unlink and passwordless DELETE on AccountPage", async () => {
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
        if (url.includes("/api/v1/auth/google/link") && init?.method === "DELETE") {
          return new Response(
            JSON.stringify({
              user: {
                id: "22222222-2222-4222-8222-222222222222",
                email: "g@example.com",
                displayName: "Google User",
                emailVerified: true,
                googleLinked: false,
                hasPassword: true,
                status: "ACTIVE",
                createdAt: new Date().toISOString(),
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes("/api/v1/auth/account") && init?.method === "DELETE") {
          return new Response(JSON.stringify({ status: "deleted" }), { status: 200 });
        }
        return new Response(JSON.stringify({}), { status: 200 });
      }),
    );

    const { unmount } = render(
      <AuthPage googleSignInConfigured={true} onAuthenticated={vi.fn()} />,
    );
    expect(screen.getByRole("link", { name: /Continue with Google/i })).toBeInTheDocument();
    unmount();

    // Password + Google user unlinks Google
    const { unmount: unmountAccount } = render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "g@example.com",
          displayName: "Google User",
          emailVerified: true,
          googleLinked: true,
          hasPassword: true,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={true}
        googleSignInConfigured={true}
        onLoggedOut={onLoggedOut}
      />,
    );
    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "Unlink Google" }).length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Unlink Google" })[0]!);
    await waitFor(() => {
      expect(screen.getAllByText("Not Linked").length).toBeGreaterThan(0);
    });
    unmountAccount();

    // Google-only user deletes account with DELETE confirmation
    render(
      <AccountPage
        user={{
          id: "22222222-2222-4222-8222-222222222222",
          email: "g@example.com",
          displayName: "Google Only",
          emailVerified: true,
          googleLinked: true,
          hasPassword: false,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
        }}
        csrfToken="csrf-123"
        oauthConfigured={true}
        googleSignInConfigured={true}
        onLoggedOut={onLoggedOut}
      />,
    );
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Delete Local Account" })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete Local Account" }));
    fireEvent.change(screen.getByPlaceholderText(/Type DELETE to confirm/i), {
      target: { value: "DELETE" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Permanent Deletion" }));
    await waitFor(() => {
      expect(onLoggedOut).toHaveBeenCalledTimes(1);
    });

    vi.unstubAllGlobals();
  });
});
