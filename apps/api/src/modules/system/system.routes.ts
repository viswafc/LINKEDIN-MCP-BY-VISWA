import { Router, type Request, type Response } from "express";
import {
  APP_NAME,
  APP_TAGLINE,
  APP_VERSION,
  CURRENT_PHASE,
  INFRASTRUCTURE_CAPABILITIES,
  type SystemInfoResponse,
} from "@linkedin-mcp/shared";
import type { AppConfig } from "../../config/env.js";
import { buildInteroperabilityCatalog, buildOpenApiDocument } from "./interoperability.js";

export function buildSystemInfoPayload(config: AppConfig): SystemInfoResponse {
  return {
    name: APP_NAME,
    tagline: APP_TAGLINE,
    version: APP_VERSION,
    phase: CURRENT_PHASE,
    environment: config.NODE_ENV,
    capabilities: {
      implemented: [...INFRASTRUCTURE_CAPABILITIES],
      linkedinIntegration: {
        available: false,
        oauthConfigured: config.linkedinConfigured,
        message: config.linkedinConfigured
          ? "LinkedIn OAuth is configured. Publishing is planned for Phase 3."
          : "LinkedIn OAuth is not configured on this server. Publishing is planned for Phase 3.",
      },
    },
    mcp: {
      enabled: config.MCP_ENABLED,
      transport: "streamable-http",
      mode: config.MCP_REQUIRE_AUTH ? "authenticated-oauth21" : "local-development-only",
    },
    timestamp: new Date().toISOString(),
  };
}

export function createSystemRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/info", (_req: Request, res: Response) => {
    res.status(200).json(buildSystemInfoPayload(config));
  });

  router.get("/integrations", (_req: Request, res: Response) => {
    res.status(200).json(buildInteroperabilityCatalog(config));
  });

  router.get("/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(buildOpenApiDocument(config));
  });

  return router;
}
