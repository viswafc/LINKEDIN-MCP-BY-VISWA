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
        oauthConfigured: false,
        message:
          "LinkedIn OAuth and publishing are not implemented in Phase 1. Planned for Phases 2–3.",
      },
    },
    mcp: {
      enabled: config.MCP_ENABLED,
      transport: "streamable-http",
      mode: "local-development-only",
    },
    timestamp: new Date().toISOString(),
  };
}

export function createSystemRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/info", (_req: Request, res: Response) => {
    res.status(200).json(buildSystemInfoPayload(config));
  });

  return router;
}
