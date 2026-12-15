import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler, type NodeMcpRequestHandler } from "@modelcontextprotocol/node";
import {
  APP_NAME,
  APP_VERSION,
  CURRENT_PHASE,
  ServiceStatusToolOutputSchema,
  SystemInfoResponseSchema,
  type ServiceStatusToolOutput,
} from "@linkedin-mcp/shared";
import type { Logger } from "pino";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { DatabaseClient } from "../infrastructure/database.js";
import { buildSystemInfoPayload } from "../modules/system/system.routes.js";

export interface McpRuntime {
  handler: NodeMcpRequestHandler;
  close(): Promise<void>;
}

export function createPhase1McpServer(
  config: AppConfig,
  db: DatabaseClient,
  startedAtMs: number,
): McpServer {
  const server = new McpServer({
    name: APP_NAME,
    version: APP_VERSION,
  });

  server.registerTool(
    "get_system_info",
    {
      title: "Get System Info",
      description:
        "Returns non-sensitive application metadata, current implementation phase, and LinkedIn integration availability.",
      inputSchema: z.object({}).strict(),
      outputSchema: SystemInfoResponseSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const output = buildSystemInfoPayload(config);
      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "get_service_status",
    {
      title: "Get Service Status",
      description:
        "Returns live application and PostgreSQL readiness status without exposing secrets or fabricated LinkedIn account state.",
      inputSchema: z.object({}).strict(),
      outputSchema: ServiceStatusToolOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () => {
      const dbStatus = await db.checkReadiness(2_000);
      const output: ServiceStatusToolOutput = {
        status: dbStatus === "up" ? "ready" : "degraded",
        application: {
          name: APP_NAME,
          version: APP_VERSION,
          phase: CURRENT_PHASE,
          uptimeSeconds: Number(((Date.now() - startedAtMs) / 1000).toFixed(2)),
        },
        database: {
          status: dbStatus,
        },
        linkedin: {
          available: false,
          oauthConfigured: false,
          message:
            "LinkedIn OAuth, publishing, scheduling, and analytics are not implemented in Phase 1.",
        },
        timestamp: new Date().toISOString(),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      };
    },
  );

  return server;
}

export function createMcpRuntime(
  config: AppConfig,
  db: DatabaseClient,
  logger: Logger,
  startedAtMs: number,
): McpRuntime {
  const mcpHttpHandler = createMcpHandler(() => createPhase1McpServer(config, db, startedAtMs), {
    onerror: (error) => {
      logger.error({ err: error.message }, "mcp_handler_error");
    },
  });

  const nodeHandler = toNodeHandler(mcpHttpHandler, {
    onerror: (error) => {
      logger.error({ err: error.message }, "mcp_node_adapter_error");
    },
  });

  return {
    handler: nodeHandler,
    async close(): Promise<void> {
      await mcpHttpHandler.close();
    },
  };
}
