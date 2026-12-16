import { describe, expect, it } from "vitest";
import { parseEnv } from "../../src/config/env.js";

describe("parseEnv", () => {
  it("parses valid development configuration", () => {
    const config = parseEnv({
      NODE_ENV: "development",
      PORT: "3000",
      DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5432/linkedin_mcp_dev",
    });

    expect(config.NODE_ENV).toBe("development");
    expect(config.PORT).toBe(3000);
    expect(config.HOST).toBe("127.0.0.1");
    expect(config.MCP_ENABLED).toBe(true);
    expect(config.effectiveDatabaseUrl).toContain("linkedin_mcp_dev");
  });

  it("rejects missing DATABASE_URL outside test environment", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "development",
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it("rejects invalid port numbers", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "test",
        PORT: "99999",
      }),
    ).toThrow(/PORT/);
  });

  it("rejects unsafe production settings (wildcard CORS and unauthenticated MCP)", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
        CORS_ALLOWED_ORIGINS: "*",
        MCP_ENABLED: "true",
      }),
    ).toThrow(/Wildcard '\*' CORS origin is forbidden in production/);

    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
        CORS_ALLOWED_ORIGINS: "https://app.example.com",
        SESSION_SECRET: "a".repeat(32),
        JWT_SIGNING_SECRET: "b".repeat(32),
        CREDENTIAL_ENCRYPTION_KEY: "c".repeat(44),
        MCP_ENABLED: "true",
        MCP_REQUIRE_AUTH: "false",
      }),
    ).toThrow(/MCP_REQUIRE_AUTH=false/);

    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        HOST: "0.0.0.0",
        APP_BASE_URL: "http://example.com",
        DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
        CORS_ALLOWED_ORIGINS: "https://app.example.com",
        SESSION_SECRET: "a".repeat(32),
        JWT_SIGNING_SECRET: "b".repeat(32),
        CREDENTIAL_ENCRYPTION_KEY: "c".repeat(44),
        MCP_ENABLED: "false",
      }),
    ).toThrow(/HTTPS/);
  });

  it("never echoes secret DATABASE_URL values in validation error messages", () => {
    const secretPassword = "very-secret-db-password-98765";
    let caughtMessage = "";
    try {
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: `postgresql://postgres:${secretPassword}@db.example.com:5432/prod`,
        MCP_ENABLED: "true",
      });
    } catch (err) {
      caughtMessage = err instanceof Error ? err.message : String(err);
    }

    expect(caughtMessage).not.toContain(secretPassword);
  });

  it("rejects test email adapter and invalid base64 encryption key length", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
        CORS_ALLOWED_ORIGINS: "https://app.example.com",
        SESSION_SECRET: "a".repeat(32),
        JWT_SIGNING_SECRET: "b".repeat(32),
        CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
        EMAIL_DELIVERY_MODE: "memory",
        MCP_ENABLED: "false",
      }),
    ).toThrow(/EMAIL_DELIVERY_MODE/);

    expect(() =>
      parseEnv({
        NODE_ENV: "development",
        DATABASE_URL: "postgresql://user:super_secret_pw@127.0.0.1:5432/dev",
        CREDENTIAL_ENCRYPTION_KEY: Buffer.from("too-short").toString("base64"),
      }),
    ).toThrow(/32 bytes/);
  });

  it("fails closed in production on http issuer/resource URLs or wildcard MCP_ALLOWED_HOSTS", () => {
    const baseProd = {
      NODE_ENV: "production",
      DATABASE_URL: "postgresql://user:super_secret_pw@db.example.com:5432/prod",
      APP_BASE_URL: "https://mcp.example.com",
      CORS_ALLOWED_ORIGINS: "https://app.example.com",
      SESSION_SECRET: "a".repeat(32),
      JWT_SIGNING_SECRET: "b".repeat(32),
      CREDENTIAL_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
      MCP_ENABLED: "true",
      MCP_REQUIRE_AUTH: "true",
    };

    expect(() => parseEnv({ ...baseProd, AUTH_ISSUER_URL: "http://mcp.example.com" })).toThrow(
      /AUTH_ISSUER_URL/,
    );

    expect(() => parseEnv({ ...baseProd, MCP_RESOURCE_URL: "http://mcp.example.com/mcp" })).toThrow(
      /MCP_RESOURCE_URL/,
    );

    expect(() => parseEnv({ ...baseProd, MCP_ALLOWED_HOSTS: "*.example.com" })).toThrow(
      /MCP_ALLOWED_HOSTS/,
    );
  });
});
