import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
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
});
