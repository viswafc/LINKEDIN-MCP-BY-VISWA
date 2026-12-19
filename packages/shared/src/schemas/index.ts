import { z } from "zod";

export const HealthLiveResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.string(),
  timestamp: z.string(),
});

export const DatabaseCheckStatusSchema = z.enum(["up", "down", "not_configured"]);

export const HealthReadyResponseSchema = z.object({
  status: z.enum(["ready", "not_ready"]),
  checks: z.object({
    database: DatabaseCheckStatusSchema,
  }),
  timestamp: z.string(),
});

export const LinkedInIntegrationStatusSchema = z.object({
  available: z.boolean(),
  oauthConfigured: z.boolean(),
  livePublishEnabled: z.boolean().default(false),
  message: z.string(),
});

export const SystemInfoResponseSchema = z.object({
  name: z.string(),
  tagline: z.string(),
  version: z.string(),
  phase: z.string(),
  environment: z.string(),
  capabilities: z.object({
    implemented: z.array(z.string()),
    linkedinIntegration: LinkedInIntegrationStatusSchema,
    googleSignInConfigured: z.boolean().default(false),
  }),
  mcp: z.object({
    enabled: z.boolean(),
    transport: z.literal("streamable-http"),
    mode: z.enum(["local-development-only", "authenticated-oauth21"]),
    toolCount: z.number().int().positive().default(28),
    endpointPath: z.string().default("/mcp"),
  }),
  timestamp: z.string(),
});

export const ServiceStatusToolOutputSchema = z.object({
  status: z.enum(["ready", "degraded"]),
  application: z.object({
    name: z.string(),
    version: z.string(),
    phase: z.string(),
    uptimeSeconds: z.number().nonnegative(),
  }),
  database: z.object({
    status: DatabaseCheckStatusSchema,
  }),
  linkedin: LinkedInIntegrationStatusSchema,
  timestamp: z.string(),
});

export * from "./auth.js";
export * from "./publishing.js";
