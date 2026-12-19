import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import type { DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";

describe("Phase 5 AI Platform Interoperability & OpenAPI Fallback", () => {
  const stubDb: DatabaseClient = {
    prisma: null,
    async checkReadiness() {
      return "up";
    },
    async disconnect() {
      // No-op
    },
  };

  function makeApp() {
    const config = parseEnv({
      NODE_ENV: "test",
      APP_BASE_URL: "http://127.0.0.1:3000",
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
      MCP_ENABLED: "true",
      MCP_REQUIRE_AUTH: "true",
    });
    return createApp({
      config,
      logger: createLogger({ level: "silent", nodeEnv: "test" }),
      db: stubDb,
    });
  }

  it("exposes accurate non-sensitive client compatibility matrix and per-platform configs", async () => {
    const { app } = makeApp();
    const res = await request(app).get("/api/v1/system/integrations");
    expect(res.status).toBe(200);
    expect(res.body.mcpEndpoint).toBe("http://127.0.0.1:3000/mcp");
    expect(res.body.protectedResourceMetadata).toContain(
      "/.well-known/oauth-protected-resource/mcp",
    );
    expect(res.body.authorizationServerMetadata).toContain(
      "/.well-known/oauth-authorization-server",
    );

    const byId = new Map<string, Record<string, unknown>>(
      (res.body.platforms as Array<Record<string, unknown>>).map((p) => [String(p["id"]), p]),
    );

    expect(byId.get("cursor")?.["configExample"]).toMatchObject({
      mcpServers: { "linkedin-mcp-by-viswa": { url: "http://127.0.0.1:3000/mcp" } },
    });
    expect(byId.get("vscode")?.["configExample"]).toMatchObject({
      servers: { "linkedin-mcp-by-viswa": { type: "http", url: "http://127.0.0.1:3000/mcp" } },
    });
    expect(byId.get("gemini-cli")?.["localSupported"]).toBe(true);
    expect(byId.get("gemini-consumer")?.["localSupported"]).toBe(false);
    expect(byId.get("gemini-consumer")?.["remoteHttpsRequired"]).toBe(true);
    expect(byId.get("chatgpt")?.["remoteHttpsRequired"]).toBe(true);
    expect(byId.get("claude")?.["remoteHttpsRequired"]).toBe(true);

    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    expect(raw).not.toContain("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
  });

  it("exposes OpenAPI 3.1 fallback document at /api/v1/openapi.json and /api/v1/system/openapi.json", async () => {
    const { app } = makeApp();
    const r1 = await request(app).get("/api/v1/openapi.json");
    const r2 = await request(app).get("/api/v1/system/openapi.json");
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.openapi).toBe("3.1.0");
    expect(Object.keys(r1.body.paths as Record<string, unknown>)).toEqual(
      expect.arrayContaining([
        "/api/v1/drafts",
        "/api/v1/drafts/{draftId}/preview",
        "/api/v1/drafts/{draftId}/approvals",
        "/api/v1/publications",
      ]),
    );

    const { generateClientConfig } = await import("../../src/modules/system/interoperability.js");
    const cfg = parseEnv({
      NODE_ENV: "test",
      APP_BASE_URL: "http://127.0.0.1:3000",
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
      MCP_ENABLED: "true",
      MCP_REQUIRE_AUTH: "true",
    });
    const snippet = generateClientConfig(cfg, "cursor", "https://custom.example.com/");
    expect(snippet.targetFile).toBe(".cursor/mcp.json");
    expect(JSON.stringify(snippet.configSnippet)).toContain("https://custom.example.com/mcp");
    expect(() => generateClientConfig(cfg, "unknown-client")).toThrow(
      /Unsupported integration client identifier/,
    );
  });
});
