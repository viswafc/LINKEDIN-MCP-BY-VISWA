import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchAccountPermissions,
  fetchCurrentUser,
  initiateLinkedInConnect,
  listLinkedInAccounts,
  listOAuthGrants,
  logoutUser,
  registerUser,
  unlinkGoogleAccount,
  updateLinkedInPublishingPolicy,
} from "../src/services/authApi.js";

describe("authApi client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("handles fetchCurrentUser 200 and 401 responses", async () => {
    const validUser = {
      id: "22222222-2222-4222-8222-222222222222",
      email: "user@example.com",
      displayName: "Viswa",
      emailVerified: true,
      status: "ACTIVE",
      createdAt: new Date().toISOString(),
    };
    const payload = { user: validUser, csrfToken: "csrf-me-token" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
    );
    expect(await fetchCurrentUser()).toEqual(payload);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 })),
    );
    expect(await fetchCurrentUser()).toBeNull();
  });

  it("initiates LinkedIn connect and surfaces HTTP error messages cleanly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ authorizeUrl: "https://linkedin.com/auth", expiresAt: "x" }),
            {
              status: 200,
            },
          ),
      ),
    );
    expect((await initiateLinkedInConnect("csrf")).authorizeUrl).toBe("https://linkedin.com/auth");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("plain failure", { status: 500 })),
    );
    await expect(
      registerUser({ email: "a@b.com", password: "password12345", displayName: "A" }),
    ).rejects.toThrow(/HTTP 500/);
    await expect(logoutUser("csrf", false)).rejects.toThrow(/HTTP 500/);
    await expect(listLinkedInAccounts()).rejects.toThrow(/HTTP 500/);
    await expect(listOAuthGrants()).rejects.toThrow(/HTTP 500/);
    await expect(fetchAccountPermissions("acc-1")).rejects.toThrow(/HTTP 500/);
    await expect(updateLinkedInPublishingPolicy("acc-1", "DIRECT", "csrf")).rejects.toThrow(
      /HTTP 500/,
    );
    await expect(unlinkGoogleAccount("csrf")).rejects.toThrow(/HTTP 500/);
  });

  it("handles fetchAccountPermissions and updateLinkedInPublishingPolicy success responses", async () => {
    const accountId = "33333333-3333-4333-8333-333333333333";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/permissions")) {
          return new Response(
            JSON.stringify({
              permissions: {
                accountId,
                status: "CONNECTED",
                grantedScopes: ["openid", "profile", "email", "w_member_social"],
                capabilities: {
                  canResolveIdentity: true,
                  canPublishPersonalText: true,
                  canPublishOrganization: false,
                  canReadAnalytics: false,
                },
                tokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
                reauthorizationRequired: false,
              },
            }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({
            account: {
              id: accountId,
              provider: "linkedin",
              providerSubject: "person-1",
              displayName: "Viswa",
              email: "v@example.com",
              avatarUrl: null,
              grantedScopes: ["openid", "w_member_social"],
              status: "CONNECTED",
              publishingMode: "DIRECT",
              directPublishEnabledAt: new Date().toISOString(),
              tokenExpiresAt: new Date(Date.now() + 86_400_000).toISOString(),
              lastValidatedAt: null,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          }),
          { status: 200 },
        );
      }),
    );

    const perms = await fetchAccountPermissions(accountId);
    expect(perms.capabilities.canPublishPersonalText).toBe(true);
    const updated = await updateLinkedInPublishingPolicy(accountId, "DIRECT", "csrf");
    expect(updated.publishingMode).toBe("DIRECT");
  });
});
