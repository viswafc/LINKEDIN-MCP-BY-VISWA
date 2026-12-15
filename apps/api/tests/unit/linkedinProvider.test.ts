import { describe, expect, it, vi } from "vitest";
import { createLinkedInProviderAdapter } from "../../src/modules/linkedin/linkedinProvider.js";

describe("LinkedInProviderAdapter", () => {
  it("builds official LinkedIn authorization URL with required parameters", () => {
    const adapter = createLinkedInProviderAdapter();
    const url = new URL(
      adapter.buildAuthorizationUrl({
        clientId: "cid-123",
        redirectUri: "http://127.0.0.1:3000/api/v1/linkedin/oauth/callback",
        scopes: ["openid", "profile", "w_member_social"],
        state: "state-abc",
        nonce: "nonce-xyz",
      }),
    );

    expect(url.origin + url.pathname).toBe("https://www.linkedin.com/oauth/v2/authorization");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("cid-123");
    expect(url.searchParams.get("state")).toBe("state-abc");
    expect(url.searchParams.get("nonce")).toBe("nonce-xyz");
  });

  it("exchanges authorization code and handles network, HTTP, and schema failures", async () => {
    const okFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ access_token: "tok-1", expires_in: 5184000 }), {
          status: 200,
        }),
    );
    const adapter = createLinkedInProviderAdapter(okFetch as unknown as typeof fetch);
    const tok = await adapter.exchangeAuthorizationCode({
      clientId: "cid",
      clientSecret: "sec",
      redirectUri: "http://127.0.0.1:3000/cb",
      code: "code-1",
    });
    expect(tok.access_token).toBe("tok-1");

    const netErr = createLinkedInProviderAdapter(
      vi.fn(async () => {
        throw new Error("ETIMEDOUT");
      }) as unknown as typeof fetch,
    );
    await expect(
      netErr.exchangeAuthorizationCode({
        clientId: "cid",
        clientSecret: "sec",
        redirectUri: "http://127.0.0.1:3000/cb",
        code: "code-1",
      }),
    ).rejects.toThrow(/token exchange request failed/);

    const badStatus = createLinkedInProviderAdapter(
      vi.fn(async () => new Response("bad", { status: 400 })) as unknown as typeof fetch,
    );
    await expect(
      badStatus.exchangeAuthorizationCode({
        clientId: "cid",
        clientSecret: "sec",
        redirectUri: "http://127.0.0.1:3000/cb",
        code: "code-1",
      }),
    ).rejects.toThrow(/HTTP 400/);

    const badSchema = createLinkedInProviderAdapter(
      vi.fn(
        async () => new Response(JSON.stringify({ wrong: true }), { status: 200 }),
      ) as unknown as typeof fetch,
    );
    await expect(
      badSchema.exchangeAuthorizationCode({
        clientId: "cid",
        clientSecret: "sec",
        redirectUri: "http://127.0.0.1:3000/cb",
        code: "code-1",
      }),
    ).rejects.toThrow(/schema validation/);
  });

  it("fetches userinfo and rejects invalid responses", async () => {
    const okFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ sub: "sub-1", name: "Viswa", email: "v@example.com" }), {
          status: 200,
        }),
    );
    const info = await createLinkedInProviderAdapter(
      okFetch as unknown as typeof fetch,
    ).fetchUserInfo("tok");
    expect(info.sub).toBe("sub-1");

    const badStatus = createLinkedInProviderAdapter(
      vi.fn(async () => new Response("unauth", { status: 401 })) as unknown as typeof fetch,
    );
    await expect(badStatus.fetchUserInfo("tok")).rejects.toThrow(/HTTP 401/);

    const badSchema = createLinkedInProviderAdapter(
      vi.fn(
        async () => new Response(JSON.stringify({}), { status: 200 }),
      ) as unknown as typeof fetch,
    );
    await expect(badSchema.fetchUserInfo("tok")).rejects.toThrow(/schema validation/);

    const netErr = createLinkedInProviderAdapter(
      vi.fn(async () => {
        throw new Error("ETIMEDOUT");
      }) as unknown as typeof fetch,
    );
    await expect(netErr.fetchUserInfo("tok")).rejects.toThrow(/userinfo request failed/);
  });
});
