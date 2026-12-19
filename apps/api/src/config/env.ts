import { z } from "zod";

const booleanFromEnv = (defaultVal: "true" | "false") =>
  z
    .enum(["true", "false", "1", "0"])
    .default(defaultVal)
    .transform((val) => val === "true" || val === "1");

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    HOST: z.string().trim().min(1).default("127.0.0.1"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_BASE_URL: z.string().url().default("http://127.0.0.1:3000"),
    WEB_BASE_URL: z.string().url().default("http://127.0.0.1:5173"),
    DATABASE_URL: optionalNonEmpty,
    TEST_DATABASE_URL: optionalNonEmpty,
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
    TRUST_PROXY: booleanFromEnv("false"),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(120),
    BODY_SIZE_LIMIT: z.string().trim().min(1).default("100kb"),

    // Phase 2: Sessions, Credential Vault & OAuth 2.1
    SESSION_SECRET: optionalNonEmpty,
    SESSION_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(3_600_000),
    SESSION_ABSOLUTE_TIMEOUT_MS: z.coerce.number().int().positive().default(604_800_000),
    JWT_SIGNING_SECRET: optionalNonEmpty,
    CREDENTIAL_ENCRYPTION_KEY: optionalNonEmpty,
    CREDENTIAL_ENCRYPTION_KEY_VERSION: z.coerce.number().int().positive().default(1),
    EMAIL_DELIVERY_MODE: z.enum(["disabled", "memory", "webhook", "smtp"]).default("disabled"),
    EMAIL_WEBHOOK_URL: optionalNonEmpty,
    EMAIL_WEBHOOK_TOKEN: optionalNonEmpty,
    EMAIL_FROM: optionalNonEmpty,
    SMTP_HOST: optionalNonEmpty,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanFromEnv("false"),
    SMTP_USER: optionalNonEmpty,
    SMTP_PASS: optionalNonEmpty,
    EMAIL_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(10_000),
    EMAIL_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
    SCHEDULER_POLL_MS: z.coerce.number().int().min(0).max(3_600_000).default(30_000),

    // Phase 2: LinkedIn OAuth 2.0 / OIDC (optional in dev/test)
    LINKEDIN_CLIENT_ID: optionalNonEmpty,
    LINKEDIN_CLIENT_SECRET: optionalNonEmpty,
    LINKEDIN_REDIRECT_URI: z
      .string()
      .url()
      .default("http://127.0.0.1:3000/api/v1/linkedin/oauth/callback"),

    // v1.0.0: Google Sign-In OAuth 2.0 / OIDC (optional in dev/test)
    GOOGLE_CLIENT_ID: optionalNonEmpty,
    GOOGLE_CLIENT_SECRET: optionalNonEmpty,
    GOOGLE_REDIRECT_URI: optionalNonEmpty,
    LINKEDIN_SCOPES: z
      .string()
      .default("openid profile email w_member_social")
      .transform((val) =>
        val
          .split(/\s+/)
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    LINKEDIN_API_VERSION: z
      .string()
      .regex(/^\d{6}$/, "LINKEDIN_API_VERSION must be YYYYMM format")
      .default("202611"),
    LINKEDIN_PUBLISH_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(15_000),
    PUBLICATION_APPROVAL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    PUBLICATION_RATE_LIMIT: z.coerce.number().int().min(1).max(100).default(10),
    LINKEDIN_LIVE_PUBLISH_ENABLED: booleanFromEnv("false"),

    // MCP & OAuth 2.1 Resource Server
    MCP_ENABLED: booleanFromEnv("true"),
    MCP_REQUIRE_AUTH: booleanFromEnv("false"),
    MCP_ALLOWED_HOSTS: z
      .string()
      .default("127.0.0.1:3000,localhost:3000")
      .transform((val) =>
        val
          .split(",")
          .map((host) => host.trim())
          .filter(Boolean),
      ),
    AUTH_ISSUER_URL: optionalNonEmpty,
    MCP_RESOURCE_URL: optionalNonEmpty,
    OAUTH_SIGNING_ALG: z.enum(["RS256", "ES256"]).default("RS256"),
    OAUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),

    // Object Storage (S3/R2-compatible persistent media storage)
    OBJECT_STORAGE_ENDPOINT: optionalNonEmpty,
    OBJECT_STORAGE_BUCKET: optionalNonEmpty,
    OBJECT_STORAGE_REGION: z.string().trim().min(1).default("auto"),
    OBJECT_STORAGE_ACCESS_KEY_ID: optionalNonEmpty,
    OBJECT_STORAGE_SECRET_ACCESS_KEY: optionalNonEmpty,

    // Free-Tier Quota Enforcement
    MAX_DRAFTS_PER_USER: z.coerce.number().int().min(1).max(10_000).default(100),
    MAX_MEDIA_ASSETS_PER_USER: z.coerce.number().int().min(1).max(1_000).default(50),
    MAX_MEDIA_STORAGE_BYTES_PER_USER: z.coerce
      .number()
      .int()
      .min(1024)
      .max(10 * 1024 * 1024 * 1024)
      .default(100 * 1024 * 1024),
    MAX_ACTIVE_SCHEDULES_PER_USER: z.coerce.number().int().min(1).max(500).default(25),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "test" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is required in development and production",
      });
    }

    if (data.CREDENTIAL_ENCRYPTION_KEY) {
      const decoded = Buffer.from(data.CREDENTIAL_ENCRYPTION_KEY, "base64");
      if (decoded.length !== 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CREDENTIAL_ENCRYPTION_KEY"],
          message: "CREDENTIAL_ENCRYPTION_KEY must be base64 encoding of exactly 32 bytes",
        });
      }
    }

    if (data.NODE_ENV === "production") {
      if (data.EMAIL_DELIVERY_MODE === "memory") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["EMAIL_DELIVERY_MODE"],
          message: "In-memory test email delivery adapter is forbidden in production",
        });
      }
      if (data.EMAIL_DELIVERY_MODE === "webhook" && !data.EMAIL_WEBHOOK_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["EMAIL_WEBHOOK_URL"],
          message: "EMAIL_WEBHOOK_URL is required when EMAIL_DELIVERY_MODE=webhook",
        });
      }
      if (data.EMAIL_DELIVERY_MODE === "smtp" && (!data.SMTP_HOST || !data.EMAIL_FROM)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [!data.SMTP_HOST ? "SMTP_HOST" : "EMAIL_FROM"],
          message: "SMTP_HOST and EMAIL_FROM are required when EMAIL_DELIVERY_MODE=smtp",
        });
      }
      if (data.CORS_ALLOWED_ORIGINS.includes("*")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["CORS_ALLOWED_ORIGINS"],
          message: "Wildcard '*' CORS origin is forbidden in production",
        });
      }
      if (data.MCP_ENABLED && !data.MCP_REQUIRE_AUTH) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MCP_REQUIRE_AUTH"],
          message:
            "Unauthenticated MCP endpoint (MCP_REQUIRE_AUTH=false) is forbidden in production",
        });
      }
      if (data.APP_BASE_URL.startsWith("http://")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["APP_BASE_URL"],
          message: "Production APP_BASE_URL must use HTTPS",
        });
      }
      if (data.AUTH_ISSUER_URL && data.AUTH_ISSUER_URL.startsWith("http://")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["AUTH_ISSUER_URL"],
          message: "Production AUTH_ISSUER_URL must use HTTPS",
        });
      }
      if (data.MCP_RESOURCE_URL && data.MCP_RESOURCE_URL.startsWith("http://")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MCP_RESOURCE_URL"],
          message: "Production MCP_RESOURCE_URL must use HTTPS",
        });
      }
      if (data.MCP_ALLOWED_HOSTS.some((host) => host.includes("*"))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["MCP_ALLOWED_HOSTS"],
          message: "Wildcard hosts in MCP_ALLOWED_HOSTS are forbidden in production",
        });
      }
      for (const secretField of [
        "SESSION_SECRET",
        "JWT_SIGNING_SECRET",
        "CREDENTIAL_ENCRYPTION_KEY",
      ] as const) {
        if (!data[secretField] || data[secretField].length < 32) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [secretField],
            message: `${secretField} must be configured (>= 32 chars) in production`,
          });
        }
      }
    }
  });

export type AppConfig = z.infer<typeof envSchema> & {
  effectiveDatabaseUrl: string | undefined;
  effectiveIssuerUrl: string;
  effectiveMcpResourceUrl: string;
  linkedinConfigured: boolean;
  googleConfigured: boolean;
  effectiveGoogleRedirectUri: string;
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

  const effectiveIssuerUrl = parsed.data.AUTH_ISSUER_URL ?? parsed.data.APP_BASE_URL;
  const effectiveMcpResourceUrl =
    parsed.data.MCP_RESOURCE_URL ?? `${parsed.data.APP_BASE_URL.replace(/\/$/, "")}/mcp`;
  const effectiveGoogleRedirectUri =
    parsed.data.GOOGLE_REDIRECT_URI ??
    `${parsed.data.APP_BASE_URL.replace(/\/$/, "")}/api/v1/auth/google/callback`;

  return {
    ...parsed.data,
    effectiveDatabaseUrl,
    effectiveIssuerUrl,
    effectiveMcpResourceUrl,
    linkedinConfigured: Boolean(
      parsed.data.LINKEDIN_CLIENT_ID && parsed.data.LINKEDIN_CLIENT_SECRET,
    ),
    googleConfigured: Boolean(parsed.data.GOOGLE_CLIENT_ID && parsed.data.GOOGLE_CLIENT_SECRET),
    effectiveGoogleRedirectUri,
  };
}
