import { describe, expect, it, vi } from "vitest";
import {
  createLinkedInPublishingProvider,
  formatLinkedInCommentary,
} from "../../src/modules/linkedin/linkedinPublishingProvider.js";
import {
  buildCanonicalIntent,
  computeContentHash,
  computeIntentHash,
  deterministicStringify,
  toPersonAuthorUrn,
} from "../../src/modules/publishing/canonicalIntent.js";
import { validatePostContent } from "../../src/modules/publishing/contentValidator.js";
import {
  assertValidPublicationTransition,
  canTransitionPublication,
} from "../../src/modules/publishing/publicationStateMachine.js";

describe("Phase 3 Core: Canonical Intent, Validation, State Machine & Provider Adapter", () => {
  it("computes deterministic canonical intent hashes sensitive to every security field", () => {
    expect(toPersonAuthorUrn("abc123")).toBe("urn:li:person:abc123");
    expect(toPersonAuthorUrn("urn:li:person:abc123")).toBe("urn:li:person:abc123");

    const base = buildCanonicalIntent({
      ownerUserId: "u1",
      linkedAccountId: "a1",
      providerSubject: "sub1",
      draftId: "d1",
      draftVersionId: "v1",
      text: "Hello LinkedIn",
      visibility: "PUBLIC",
    });
    const h1 = computeIntentHash(base);
    expect(h1).toHaveLength(64);
    expect(h1).toBe(computeIntentHash({ ...base }));
    expect(computeIntentHash({ ...base, text: "Hello LinkedIn!" })).not.toBe(h1);
    expect(computeIntentHash({ ...base, visibility: "CONNECTIONS" })).not.toBe(h1);
    expect(computeIntentHash({ ...base, linkedAccountId: "a2" })).not.toBe(h1);
    expect(computeIntentHash({ ...base, draftVersionId: "v2" })).not.toBe(h1);
    expect(computeContentHash("Hello", "PUBLIC")).not.toBe(
      computeContentHash("Hello", "CONNECTIONS"),
    );
    expect(deterministicStringify({ b: [2, 1], a: null, c: { y: 1, z: 2 } })).toBe(
      '{"a":null,"b":[2,1],"c":{"y":1,"z":2}}',
    );
  });

  it("validates Unicode length, whitespace, permissions, and token expiration", () => {
    const readyAccount = {
      status: "CONNECTED" as const,
      grantedScopes: ["openid", "w_member_social"],
      tokenExpiresAt: new Date(Date.now() + 60_000),
      credentialStatus: "ACTIVE" as const,
    };

    expect(
      validatePostContent({ text: "   \n\t ", visibility: "PUBLIC", account: readyAccount }).valid,
    ).toBe(false);

    const exact3000 = "🚀".repeat(3000);
    const ok = validatePostContent({
      text: exact3000,
      visibility: "CONNECTIONS",
      account: readyAccount,
    });
    expect(ok.valid).toBe(true);
    expect(ok.characterCount).toBe(3000);
    expect(ok.accountReady).toBe(true);

    const tooLong = validatePostContent({
      text: "a".repeat(3001),
      visibility: "PUBLIC",
      account: readyAccount,
    });
    expect(tooLong.valid).toBe(false);

    const missingScope = validatePostContent({
      text: "Valid text",
      visibility: "PUBLIC",
      account: { ...readyAccount, grantedScopes: ["openid"] },
    });
    expect(missingScope.accountReady).toBe(false);
    expect(missingScope.missingPermissions).toEqual(["w_member_social"]);

    const expired = validatePostContent({
      text: "Valid text",
      visibility: "PUBLIC",
      account: { ...readyAccount, tokenExpiresAt: new Date(Date.now() - 1000) },
    });
    expect(expired.accountReady).toBe(false);

    const invalidVis = validatePostContent({
      text: "Valid text",
      visibility: "INVALID" as unknown as "PUBLIC",
      account: { ...readyAccount, status: "REVOKED", credentialStatus: null },
    });
    expect(invalidVis.valid).toBe(false);
    expect(invalidVis.accountReady).toBe(false);
  });

  it("enforces legal publication state machine transitions", () => {
    expect(canTransitionPublication("VALIDATED", "AWAITING_APPROVAL")).toBe(true);
    expect(canTransitionPublication("APPROVED", "PUBLISHING")).toBe(true);
    expect(canTransitionPublication("PUBLISHING", "PUBLISHED")).toBe(true);
    expect(canTransitionPublication("PUBLISHING", "OUTCOME_UNKNOWN")).toBe(true);
    expect(canTransitionPublication("VALIDATED", "PUBLISHED")).toBe(false);
    expect(canTransitionPublication("OUTCOME_UNKNOWN", "PUBLISHING")).toBe(false);
    expect(canTransitionPublication("PUBLISHED", "FAILED")).toBe(false);
    expect(() => assertValidPublicationTransition("PUBLISHED", "PUBLISHING")).toThrow(/Illegal/);
  });

  it("constructs official /rest/posts requests and maps HTTP, header, and network outcomes", async () => {
    const intent = buildCanonicalIntent({
      ownerUserId: "u1",
      linkedAccountId: "a1",
      providerSubject: "member42",
      draftId: "d1",
      draftVersionId: "v1",
      text: "Official REST Posts test",
      visibility: "PUBLIC",
    });

    const okFetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://api.linkedin.com/rest/posts");
      const headers = init?.headers as Record<string, string>;
      expect(headers["LinkedIn-Version"]).toBe("202601");
      expect(headers["X-Restli-Protocol-Version"]).toBe("2.0.0");
      expect(JSON.parse(String(init?.body))).toMatchObject({
        author: "urn:li:person:member42",
        commentary: "Official REST Posts test",
        visibility: "PUBLIC",
        lifecycleState: "PUBLISHED",
      });
      return new Response(null, {
        status: 201,
        headers: { "x-restli-id": "urn:li:share:999", "x-li-uuid": "req-1" },
      });
    });

    const okOut = await createLinkedInPublishingProvider(
      okFetch as unknown as typeof fetch,
    ).publishTextPost({ accessToken: "secret-tok", apiVersion: "202601", timeoutMs: 5000 }, intent);
    expect(okOut).toEqual({
      kind: "PUBLISHED",
      providerPostId: "urn:li:share:999",
      statusCode: 201,
      requestId: "req-1",
    });

    // 201 without x-restli-id -> OUTCOME_UNKNOWN
    const noIdProvider = createLinkedInPublishingProvider(
      vi.fn(async () => new Response(null, { status: 201 })) as unknown as typeof fetch,
    );
    expect(
      (
        await noIdProvider.publishTextPost(
          { accessToken: "t", apiVersion: "202601", timeoutMs: 5000 },
          intent,
        )
      ).kind,
    ).toBe("OUTCOME_UNKNOWN");

    // 401/403/429/400 -> FAILED
    for (const [status, cat] of [
      [401, "PROVIDER_UNAUTHORIZED"],
      [403, "PROVIDER_FORBIDDEN"],
      [429, "PROVIDER_RATE_LIMITED"],
      [400, "PROVIDER_VALIDATION_FAILED"],
    ] as const) {
      const p = createLinkedInPublishingProvider(
        vi.fn(async () => new Response("err", { status })) as unknown as typeof fetch,
      );
      const out = await p.publishTextPost(
        { accessToken: "t", apiVersion: "202601", timeoutMs: 5000 },
        intent,
      );
      expect(out).toMatchObject({ kind: "FAILED", errorCategory: cat, statusCode: status });
    }

    // 500 & network error -> OUTCOME_UNKNOWN
    const p500 = createLinkedInPublishingProvider(
      vi.fn(async () => new Response("err", { status: 502 })) as unknown as typeof fetch,
    );
    expect(
      (
        await p500.publishTextPost(
          { accessToken: "t", apiVersion: "202601", timeoutMs: 5000 },
          intent,
        )
      ).kind,
    ).toBe("OUTCOME_UNKNOWN");

    const pNet = createLinkedInPublishingProvider(
      vi.fn(async () => {
        throw new Error("ETIMEDOUT");
      }) as unknown as typeof fetch,
    );
    expect(
      (
        await pNet.publishTextPost(
          { accessToken: "t", apiVersion: "202601", timeoutMs: 5000 },
          intent,
        )
      ).kind,
    ).toBe("OUTCOME_UNKNOWN");

    // 3xx redirect -> OUTCOME_UNKNOWN with x-request-id; 418 -> INTERNAL_ERROR
    const p302 = createLinkedInPublishingProvider(
      vi.fn(
        async () => new Response(null, { status: 302, headers: { "x-request-id": "req-302" } }),
      ) as unknown as typeof fetch,
    );
    expect(
      await p302.publishTextPost(
        { accessToken: "t", apiVersion: "202611", timeoutMs: 5000 },
        intent,
      ),
    ).toMatchObject({ kind: "OUTCOME_UNKNOWN", statusCode: 302, requestId: "req-302" });

    const p418 = createLinkedInPublishingProvider(
      vi.fn(async () => new Response("teapot", { status: 418 })) as unknown as typeof fetch,
    );
    expect(
      await p418.publishTextPost(
        { accessToken: "t", apiVersion: "202611", timeoutMs: 5000 },
        intent,
      ),
    ).toMatchObject({ kind: "FAILED", errorCategory: "INTERNAL_ERROR", statusCode: 418 });
  });

  it("escapes LinkedIn Little Text reserved delimiters without truncating URLs, multiline text, Unicode, or hashtags", async () => {
    const longCaption = [
      "🚀 Launching LINKEDIN_MCP_BY_VISWA (open-source MCP server)!",
      "",
      "Repo: https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA",
      "MCP Endpoint: https://linkedin-mcp-by-viswa-api.onrender.com/mcp",
      "",
      "Details [OAuth 2.1 + PKCE] & {media: R2/B2} — zero silent truncation* <v1.0> ~test~ @viswa | #LinkedIn #MCP #TypeScript",
    ]
      .join("\n")
      .repeat(2);

    const intent = buildCanonicalIntent({
      ownerUserId: "u1",
      linkedAccountId: "a1",
      providerSubject: "member42",
      draftId: "d1",
      draftVersionId: "v1",
      text: longCaption,
      visibility: "PUBLIC",
      mediaAssetId: "m1",
    });

    let capturedPayload: { commentary?: string; content?: { media?: { id?: string } } } = {};
    const mockFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      capturedPayload = JSON.parse(String(init?.body)) as typeof capturedPayload;
      return new Response(null, {
        status: 201,
        headers: { "x-restli-id": "urn:li:share:long-1" },
      });
    });

    const out = await createLinkedInPublishingProvider(
      mockFetch as unknown as typeof fetch,
    ).publishTextPost({ accessToken: "tok", apiVersion: "202611", timeoutMs: 5000 }, intent, {
      providerAssetUrn: "urn:li:image:img-1",
      mediaType: "IMAGE",
    });

    expect(out.kind).toBe("PUBLISHED");
    expect(capturedPayload.content?.media?.id).toBe("urn:li:image:img-1");
    expect(capturedPayload.commentary).toBe(formatLinkedInCommentary(longCaption));
    expect(capturedPayload.commentary).toContain("\\(open-source MCP server\\)");
    expect(capturedPayload.commentary).toContain(
      "https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA",
    );
    expect(capturedPayload.commentary).toContain(
      "https://linkedin-mcp-by-viswa-api.onrender.com/mcp",
    );
    expect(capturedPayload.commentary).toContain("\\#LinkedIn \\#MCP \\#TypeScript");

    // Rejects over-limit captions cleanly without truncating
    const overLimit = "a".repeat(3001);
    const overIntent = buildCanonicalIntent({
      ownerUserId: "u1",
      linkedAccountId: "a1",
      providerSubject: "member42",
      draftId: "d1",
      draftVersionId: "v1",
      text: overLimit,
      visibility: "PUBLIC",
    });
    const overOut = await createLinkedInPublishingProvider(
      mockFetch as unknown as typeof fetch,
    ).publishTextPost({ accessToken: "tok", apiVersion: "202611", timeoutMs: 5000 }, overIntent);
    expect(overOut).toMatchObject({ kind: "FAILED", errorCategory: "PROVIDER_VALIDATION_FAILED" });
  });
});
