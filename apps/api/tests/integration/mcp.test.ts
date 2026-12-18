import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import type { DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";

describe("MCP Streamable HTTP Foundation", () => {
  const stubDb: DatabaseClient = {
    prisma: null,
    async checkReadiness() {
      return "up";
    },
    async disconnect() {
      // No-op
    },
  };

  let baseUrl = "";
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const config = parseEnv({
      NODE_ENV: "test",
      MCP_ENABLED: "true",
      MCP_ALLOWED_HOSTS: "127.0.0.1,localhost",
    });
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const { app, mcpRuntime } = createApp({ config, logger, db: stubDb });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });

    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    closeServer = async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await mcpRuntime.close();
    };
  });

  afterAll(async () => {
    if (closeServer) {
      await closeServer();
    }
  });

  it("initializes MCP client, discovers tools, and executes read-only tools", async () => {
    const client = new Client({ name: "phase1-test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));

    await client.connect(transport);

    const serverInfo = client.getServerVersion();
    expect(serverInfo?.name).toBe("LINKEDIN MCP BY VISWA");

    const toolsResult = await client.listTools();
    const toolNames = toolsResult.tools.map((t) => t.name);
    expect(toolNames).toEqual([
      "get_system_info",
      "get_service_status",
      "get_account_info",
      "check_permissions",
      "list_drafts",
      "get_draft",
      "get_draft_versions",
      "preview_post",
      "create_draft",
      "update_draft",
      "delete_draft",
      "request_publication_approval",
      "get_approval_status",
      "get_publication_status",
      "list_publications",
      "publish_post",
      "schedule_post",
      "reschedule_post",
      "cancel_scheduled_post",
      "get_content_calendar",
      "list_media_assets",
      "get_linkedin_connect_url",
      "disconnect_linkedin_account",
      "ingest_media_from_chat",
      "attach_media_to_draft",
      "get_publishing_policy",
      "disable_direct_publishing",
      "create_and_publish_post",
    ]);

    const resources = await client.listResources();
    expect(resources.resources.map((r) => r.uri)).toContain("linkedin://capabilities");
    const capRead = await client.readResource({ uri: "linkedin://capabilities" });
    expect(JSON.stringify(capRead.contents)).toContain("AI clients cannot self-approve posts");

    const unauthDraft = await client.callTool({ name: "list_drafts", arguments: {} });
    expect(unauthDraft.isError).toBe(true);

    const sysResult = await client.callTool({ name: "get_system_info", arguments: {} });
    expect(sysResult.isError).toBeFalsy();
    expect(sysResult.structuredContent).toMatchObject({
      name: "LINKEDIN MCP BY VISWA",
      capabilities: {
        linkedinIntegration: { available: false, oauthConfigured: false },
      },
    });

    const statusResult = await client.callTool({ name: "get_service_status", arguments: {} });
    expect(statusResult.isError).toBeFalsy();
    expect(statusResult.structuredContent).toMatchObject({
      status: "ready",
      database: { status: "up" },
      linkedin: { available: false },
    });

    await client.close();
  });

  it("rejects invalid tool arguments and unknown tools with protocol errors", async () => {
    const client = new Client({ name: "phase1-negative-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`));
    await client.connect(transport);

    const invalidArgsRes = await client.callTool({
      name: "get_system_info",
      arguments: { unexpected: "value" },
    });
    expect(invalidArgsRes.isError).toBe(true);
    expect(JSON.stringify(invalidArgsRes.content)).toContain("Input validation error");

    await expect(client.callTool({ name: "unknown_tool_xyz", arguments: {} })).rejects.toThrow();
    const badPublish = await client.callTool({ name: "publish_post", arguments: {} });
    expect(badPublish.isError).toBe(true);

    const unauthAcct = await client.callTool({ name: "get_account_info", arguments: {} });
    expect(unauthAcct.isError).toBe(true);
    expect(JSON.stringify(unauthAcct.content)).toContain("Authentication");

    const unauthPerm = await client.callTool({
      name: "check_permissions",
      arguments: { accountId: "11111111-1111-4111-8111-111111111111" },
    });
    expect(unauthPerm.isError).toBe(true);
    expect(JSON.stringify(unauthPerm.content)).toContain("Authentication");

    await client.close();
  });

  it("blocks DNS rebinding via Host header and disallowed Origin header on /mcp", async () => {
    const { request: httpRequest } = await import("node:http");
    const parsedUrl = new URL(`${baseUrl}/mcp`);

    const badHostStatus = await new Promise<number>((resolve, reject) => {
      const req = httpRequest(
        {
          hostname: parsedUrl.hostname,
          port: Number(parsedUrl.port),
          path: parsedUrl.pathname,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json, text/event-stream",
            Host: "evil.attacker.local:3000",
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      req.on("error", reject);
      req.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }));
      req.end();
    });
    expect(badHostStatus).toBe(403);

    const badOriginRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Origin: "https://evil.attacker.local",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(badOriginRes.status).toBe(403);
  });

  it("does not expose /mcp when MCP_ENABLED is false", async () => {
    const request = (await import("supertest")).default;
    const { randomBytes } = await import("node:crypto");
    const config = parseEnv({
      NODE_ENV: "production",
      APP_BASE_URL: "https://mcp.example.com",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/prod",
      CORS_ALLOWED_ORIGINS: "https://app.example.com",
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
      CREDENTIAL_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      MCP_ENABLED: "false",
    });
    const logger = createLogger({ level: "silent", nodeEnv: "test" });
    const { app, mcpRuntime } = createApp({ config, logger, db: stubDb });

    const res = await request(app).post("/mcp").send({});
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    await mcpRuntime.close();
  });
});
