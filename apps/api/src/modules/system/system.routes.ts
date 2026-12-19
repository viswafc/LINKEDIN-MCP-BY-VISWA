import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  APP_NAME,
  APP_TAGLINE,
  APP_VERSION,
  CURRENT_PHASE,
  INFRASTRUCTURE_CAPABILITIES,
  MCP_TOOL_COUNT,
  type SystemInfoResponse,
} from "@linkedin-mcp/shared";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { DatabaseClient } from "../../infrastructure/database.js";
import {
  buildInteroperabilityCatalog,
  buildOpenApiDocument,
  generateClientConfig,
} from "./interoperability.js";

const ConfigQuerySchema = z.object({
  client: z.string().trim().min(1).max(64).default("cursor"),
  baseUrl: z.string().url().optional(),
});

export function buildSystemInfoPayload(config: AppConfig): SystemInfoResponse {
  return {
    name: APP_NAME,
    tagline: APP_TAGLINE,
    version: APP_VERSION,
    phase: CURRENT_PHASE,
    environment: config.NODE_ENV,
    capabilities: {
      implemented: [...INFRASTRUCTURE_CAPABILITIES],
      googleSignInConfigured: config.googleConfigured,
      linkedinIntegration: {
        available: config.linkedinConfigured && config.LINKEDIN_LIVE_PUBLISH_ENABLED,
        oauthConfigured: config.linkedinConfigured,
        livePublishEnabled: config.LINKEDIN_LIVE_PUBLISH_ENABLED,
        message: !config.linkedinConfigured
          ? "LinkedIn OAuth is not configured on this server."
          : config.LINKEDIN_LIVE_PUBLISH_ENABLED
            ? "LinkedIn OAuth and live publishing are configured and enabled."
            : "LinkedIn OAuth is configured; live external publishing is currently disabled by server configuration.",
      },
    },
    mcp: {
      enabled: config.MCP_ENABLED,
      transport: "streamable-http",
      mode: config.MCP_REQUIRE_AUTH ? "authenticated-oauth21" : "local-development-only",
      toolCount: MCP_TOOL_COUNT,
      endpointPath: "/mcp",
    },
    timestamp: new Date().toISOString(),
  };
}

export function createSystemRouter(config: AppConfig, db?: DatabaseClient): Router {
  const router = Router();

  router.get("/info", (_req: Request, res: Response) => {
    res.status(200).json(buildSystemInfoPayload(config));
  });

  router.get("/integrations", (_req: Request, res: Response) => {
    res.status(200).json(buildInteroperabilityCatalog(config));
  });

  router.get("/integrations/config", (req: Request, res: Response) => {
    const query = ConfigQuerySchema.parse(req.query);
    try {
      res.status(200).json(generateClientConfig(config, query.client, query.baseUrl));
    } catch (err) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: err instanceof Error ? err.message : "Invalid integration client parameter",
      });
    }
  });

  router.get("/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(buildOpenApiDocument(config));
  });

  /** Privacy-safe operational counters without PII or tokens. */
  router.get("/metrics", async (_req: Request, res: Response) => {
    if (!db?.prisma) {
      res.status(200).json({
        database: { status: "unavailable" },
        counters: null,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    const dbCheck = await db.checkReadiness();
    const [
      publishedCount,
      failedPublicationsCount,
      scheduledPendingCount,
      scheduledFailedCount,
      mediaReadyCount,
    ] = await Promise.all([
      db.prisma.publication.count({ where: { status: "PUBLISHED" } }),
      db.prisma.publication.count({ where: { status: { in: ["FAILED", "OUTCOME_UNKNOWN"] } } }),
      db.prisma.scheduledPublication.count({ where: { status: "SCHEDULED" } }),
      db.prisma.scheduledPublication.count({ where: { status: "FAILED" } }),
      db.prisma.mediaAsset.count({ where: { status: "READY" } }),
    ]);

    res.status(200).json({
      database: dbCheck,
      counters: {
        publicationsSucceeded: publishedCount,
        publicationsFailedOrUnknown: failedPublicationsCount,
        schedulesPending: scheduledPendingCount,
        schedulesFailed: scheduledFailedCount,
        mediaAssetsReady: mediaReadyCount,
      },
      livePublishingEnabled: config.LINKEDIN_LIVE_PUBLISH_ENABLED,
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
