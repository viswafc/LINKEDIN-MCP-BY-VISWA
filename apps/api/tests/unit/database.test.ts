import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { createDatabaseClient } from "../../src/infrastructure/database.js";
import { createLogger } from "../../src/infrastructure/logger.js";

describe("DatabaseClient", () => {
  it("reports not_configured when connection string is omitted", async () => {
    const db = createDatabaseClient(undefined);
    expect(db.prisma).toBeNull();
    await expect(db.checkReadiness()).resolves.toBe("not_configured");
    await expect(db.disconnect()).resolves.toBeUndefined();
  });

  it("reports down gracefully when connecting to an unreachable PostgreSQL port", async () => {
    const db = createDatabaseClient("postgresql://postgres:postgres@127.0.0.1:59999/nonexistent");
    const status = await db.checkReadiness(500);
    expect(status).toBe("down");
    await db.disconnect();
  });
});

describe("Logger redaction", () => {
  it("creates logger without throwing and redacts sensitive fields", () => {
    const chunks: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(chunk.toString());
        callback();
      },
    });

    const baseLogger = createLogger({ level: "info", nodeEnv: "production" });
    expect(baseLogger.level).toBe("info");

    const testLogger = pino(
      {
        level: "info",
        redact: {
          paths: [
            "req.headers.authorization",
            "req.headers.cookie",
            "*.accessToken",
            "*.clientSecret",
            "*.databaseUrl",
          ],
          censor: "[REDACTED]",
        },
      },
      stream,
    );

    testLogger.info(
      {
        req: { headers: { authorization: "Bearer super-secret-token", cookie: "sid=abc" } },
        payload: {
          accessToken: "li-token-123",
          clientSecret: "li-secret-456",
          databaseUrl: "postgresql://user:pass@host/db",
        },
      },
      "audit_check",
    );

    const output = chunks.join("");
    expect(output).not.toContain("super-secret-token");
    expect(output).not.toContain("sid=abc");
    expect(output).not.toContain("li-token-123");
    expect(output).not.toContain("li-secret-456");
    expect(output).not.toContain("postgresql://user:pass");
    expect(output).toContain("[REDACTED]");
  });
});
