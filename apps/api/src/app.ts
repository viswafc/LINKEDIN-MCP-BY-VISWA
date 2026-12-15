import { hostHeaderValidation, originValidation } from "@modelcontextprotocol/express";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Logger } from "pino";
import type { AppConfig } from "./config/env.js";
import { AppError } from "./core/errors.js";
import type { DatabaseClient } from "./infrastructure/database.js";
import { createMcpRuntime, type McpRuntime } from "./mcp/mcpServer.js";
import { correlationIdMiddleware } from "./middleware/correlationId.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestLoggerMiddleware } from "./middleware/requestLogger.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { createSystemRouter } from "./modules/system/system.routes.js";

export interface AppInstance {
  app: Express;
  mcpRuntime: McpRuntime;
}

function extractHostname(hostOrAuthority: string): string {
  const trimmed = hostOrAuthority.trim();
  if (trimmed.startsWith("[")) {
    const endBracket = trimmed.indexOf("]");
    return endBracket !== -1 ? trimmed.slice(0, endBracket + 1) : trimmed;
  }
  const colonIdx = trimmed.indexOf(":");
  return colonIdx !== -1 ? trimmed.slice(0, colonIdx) : trimmed;
}

export function createApp(options: {
  config: AppConfig;
  logger: Logger;
  db: DatabaseClient;
  startedAtMs?: number;
}): AppInstance {
  const { config, logger, db, startedAtMs = Date.now() } = options;
  const app = express();

  app.disable("x-powered-by");
  if (config.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }

  app.use(correlationIdMiddleware);
  app.use(requestLoggerMiddleware(logger));
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
        },
      },
    }),
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.CORS_ALLOWED_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(
          new AppError({
            statusCode: 403,
            code: "FORBIDDEN_ORIGIN",
            message: "Origin is not allowed by CORS policy",
          }),
        );
      },
      credentials: true,
    }),
  );

  app.use(
    rateLimit({
      windowMs: config.RATE_LIMIT_WINDOW_MS,
      max: config.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.path === "/health/live",
    }),
  );

  app.use(express.json({ limit: config.BODY_SIZE_LIMIT }));

  // Infrastructure & versioned REST API endpoints
  app.use("/health", createHealthRouter(db));
  app.use("/api/v1/system", createSystemRouter(config));

  // Local-only Phase 1 MCP Streamable HTTP endpoint (DNS rebinding & Origin protected)
  const mcpRuntime = createMcpRuntime(config, db, logger, startedAtMs);
  if (config.MCP_ENABLED) {
    const allowedHostnames = Array.from(new Set(config.MCP_ALLOWED_HOSTS.map(extractHostname)));
    app.use(
      "/mcp",
      hostHeaderValidation(allowedHostnames),
      originValidation(allowedHostnames),
      (req, res, next) => {
        void mcpRuntime.handler(req, res, req.body).catch(next);
      },
    );
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return { app, mcpRuntime };
}
