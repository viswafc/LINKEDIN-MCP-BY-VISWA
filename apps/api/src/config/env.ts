import { z } from "zod";

const booleanFromEnv = z
  .enum(["true", "false", "1", "0"])
  .optional()
  .transform((val) => val === "true" || val === "1");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_BASE_URL: z.string().url().default("http://127.0.0.1:3000"),
    WEB_BASE_URL: z.string().url().default("http://127.0.0.1:5173"),
    DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required").optional(),
    TEST_DATABASE_URL: z.string().trim().min(1).optional(),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default("http://127.0.0.1:5173,http://localhost:5173")
      .transform((val) =>
        val
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    TRUST_PROXY: booleanFromEnv,
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
    BODY_SIZE_LIMIT: z.string().trim().min(1).default("100kb"),
    MCP_ENABLED: z
      .enum(["true", "false", "1", "0"])
      .default("true")
      .transform((val) => val === "true" || val === "1"),
    MCP_ALLOWED_HOSTS: z
      .string()
      .default("127.0.0.1:3000,localhost:3000")
      .transform((val) =>
        val
          .split(",")
          .map((host) => host.trim())
          .filter(Boolean),
      ),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "test" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in development and production",
      });
    }

    if (data.NODE_ENV === "production") {
      if (data.CORS_ALLOWED_ORIGINS.includes("*")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CORS_ALLOWED_ORIGINS"],
          message: "Wildcard '*' CORS origin is forbidden in production",
        });
      }
      if (data.MCP_ENABLED) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MCP_ENABLED"],
          message:
            "Phase 1 unauthenticated MCP endpoint must be disabled (MCP_ENABLED=false) in production until Phase 2 OAuth is implemented",
        });
      }
      if (data.HOST === "0.0.0.0" && data.APP_BASE_URL.startsWith("http://")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["APP_BASE_URL"],
          message: "Production APP_BASE_URL must use HTTPS",
        });
      }
    }
  });

export type AppConfig = z.infer<typeof envSchema> & {
  effectiveDatabaseUrl: string | undefined;
};

export function parseEnv(rawEnv: Record<string, string | undefined>): AppConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const effectiveDatabaseUrl =
    parsed.data.NODE_ENV === "test"
      ? (parsed.data.TEST_DATABASE_URL ?? parsed.data.DATABASE_URL)
      : parsed.data.DATABASE_URL;

  return {
    ...parsed.data,
    effectiveDatabaseUrl,
  };
}
