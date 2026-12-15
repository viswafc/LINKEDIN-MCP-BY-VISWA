import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { parseEnv } from "../../src/config/env.js";
import type { DatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";

function createStubDb(status: "up" | "down" | "not_configured"): DatabaseClient {
  return {
    prisma: null,
    async checkReadiness() {
      return status;
    },
    async disconnect() {
      // No-op
    },
  };
}

function makeTestApp(dbStatus: "up" | "down" | "not_configured" = "up") {
  const config = parseEnv({
    NODE_ENV: "test",
    CORS_ALLOWED_ORIGINS: "http://127.0.0.1:5173",
    BODY_SIZE_LIMIT: "1kb",
    MCP_ENABLED: "false",
  });
  const logger = createLogger({ level: "silent", nodeEnv: "test" });
  return createApp({ config, logger, db: createStubDb(dbStatus) });
}

describe("Backend REST & Security Foundation", () => {
  it("GET /health/live returns 200 ok with correlation id and security headers", async () => {
    const { app } = makeTestApp("up");
    const res = await request(app).get("/health/live").set("x-request-id", "req-test-123");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBe("req-test-123");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.body.status).toBe("ok");
  });

  it("GET /health/ready returns 200 when database is up and 503 when down", async () => {
    const upApp = makeTestApp("up").app;
    const upRes = await request(upApp).get("/health/ready");
    expect(upRes.status).toBe(200);
    expect(upRes.body).toMatchObject({ status: "ready", checks: { database: "up" } });

    const downApp = makeTestApp("down").app;
    const downRes = await request(downApp).get("/health/ready");
    expect(downRes.status).toBe(503);
    expect(downRes.body).toMatchObject({ status: "not_ready", checks: { database: "down" } });
    expect(JSON.stringify(downRes.body)).not.toContain("postgresql://");
  });

  it("GET /api/v1/system/info returns non-sensitive metadata and explicit LinkedIn unavailable status", async () => {
    const { app } = makeTestApp("up");
    const res = await request(app).get("/api/v1/system/info");

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("LINKEDIN MCP BY VISWA");
    expect(res.body.capabilities.linkedinIntegration).toEqual({
      available: false,
      oauthConfigured: false,
      message: expect.stringContaining("Phase 1"),
    });
  });

  it("returns structured 404 for unknown routes", async () => {
    const { app } = makeTestApp("up");
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.body.error.correlationId).toBeTruthy();
  });

  it("enforces CORS origin allowlist and rejects disallowed origins", async () => {
    const { app } = makeTestApp("up");
    const allowed = await request(app)
      .get("/api/v1/system/info")
      .set("Origin", "http://127.0.0.1:5173");
    expect(allowed.status).toBe(200);
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://127.0.0.1:5173");

    const blocked = await request(app)
      .get("/api/v1/system/info")
      .set("Origin", "https://evil.example.com");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("enforces JSON body size limit with 413 PAYLOAD_TOO_LARGE", async () => {
    const { app } = makeTestApp("up");
    const oversized = { data: "x".repeat(4096) };
    const res = await request(app).post("/api/v1/system/info").send(oversized);

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });
});
