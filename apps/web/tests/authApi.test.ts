import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchCurrentUser,
  initiateLinkedInConnect,
  listLinkedInAccounts,
  listOAuthGrants,
  logoutUser,
  registerUser,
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
  });
});
