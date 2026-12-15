import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler, type NodeMcpRequestHandler } from "@modelcontextprotocol/node";
import {
  APP_NAME,
  APP_VERSION,
  CURRENT_PHASE,
  LinkedAccountPermissionsSchema,
  LinkedAccountSummarySchema,
  ServiceStatusToolOutputSchema,
  SystemInfoResponseSchema,
  type ServiceStatusToolOutput,
} from "@linkedin-mcp/shared";
import type { Logger } from "pino";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import type { DatabaseClient } from "../infrastructure/database.js";
import type { LinkedInService } from "../modules/linkedin/linkedin.service.js";
import { buildSystemInfoPayload } from "../modules/system/system.routes.js";

export interface McpRuntime {
  handler: NodeMcpRequestHandler;
  close(): Promise<void>;
}

function resolveAuthenticatedUser(
  authInfo: { scopes?: string[]; extra?: Record<string, unknown> } | undefined,
  requiredScope: string,
): string | null {
  if (!authInfo?.extra || typeof authInfo.extra["userId"] !== "string") {
    return null;
  }
  const scopes = authInfo.scopes ?? [];
  if (!scopes.includes(requiredScope)) {
    return null;
  }
  return authInfo.extra["userId"];
}

export function createPhase2McpServer(
  config: AppConfig,
  db: DatabaseClient,
  linkedInService: LinkedInService,
  startedAtMs: number,
  authInfo?: { scopes?: string[]; extra?: Record<string, unknown> },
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
            "LinkedIn publishing, scheduling, and analytics are not implemented in Phase 2 (OAuth & account connection only).",
        },
        timestamp: new Date().toISOString(),
      };

      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "get_account_info",
    {
      title: "Get LinkedIn Account Info",
      description:
        "Returns sanitized LinkedIn account connection metadata owned by the authenticated user (requires OAuth 2.1 account:read scope; never exposes tokens).",
      inputSchema: z.object({ accountId: z.string().uuid().optional() }).strict(),
      outputSchema: z.object({
        accounts: z.array(LinkedAccountSummarySchema),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId }) => {
      const userId = resolveAuthenticatedUser(authInfo, "account:read");
      if (!userId) {
        return {
          content: [
            {
              type: "text",
              text: "Authentication and account:read scope are required to read linked accounts.",
            },
          ],
          isError: true,
        };
      }

      const accounts = accountId
        ? [await linkedInService.getAccount(userId, accountId)]
        : await linkedInService.listAccounts(userId);
      const output = { accounts };
      return {
        content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        structuredContent: output,
      };
    },
  );

  server.registerTool(
    "check_permissions",
    {
      title: "Check LinkedIn Account Permissions",
      description:
        "Returns granted LinkedIn scopes and derived capabilities for an owned LinkedIn account (requires OAuth 2.1 account:read scope).",
      inputSchema: z.object({ accountId: z.string().uuid() }).strict(),
      outputSchema: LinkedAccountPermissionsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId }) => {
      const userId = resolveAuthenticatedUser(authInfo, "account:read");
      if (!userId) {
        return {
          content: [
            {
              type: "text",
              text: "Authentication and account:read scope are required to check permissions.",
            },
          ],
          isError: true,
        };
      }

      const permissions = await linkedInService.getAccountPermissions(userId, accountId);
      return {
        content: [{ type: "text", text: JSON.stringify(permissions, null, 2) }],
        structuredContent: permissions,
      };
    },
  );

  return server;
}

export function createMcpRuntime(
  config: AppConfig,
  db: DatabaseClient,
  linkedInService: LinkedInService,
  logger: Logger,
  startedAtMs: number,
): McpRuntime {
  const mcpHttpHandler = createMcpHandler(
    (ctx) => createPhase2McpServer(config, db, linkedInService, startedAtMs, ctx.authInfo),
    {
      onerror: (error) => {
        logger.error({ err: error.message }, "mcp_handler_error");
      },
    },
  );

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
