import { createHash } from "node:crypto";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler, type NodeMcpRequestHandler } from "@modelcontextprotocol/node";
import {
  APP_NAME,
  APP_VERSION,
  ApprovalRequestToolOutputSchema,
  ApprovalSummarySchema,
  CURRENT_PHASE,
  DraftSummarySchema,
  DraftVersionSchema,
  LINKEDIN_POST_MAX_LENGTH,
  LinkedAccountPermissionsSchema,
  LinkedAccountSummarySchema,
  MediaAssetSummarySchema,
  PostVisibilitySchema,
  PreviewResponseSchema,
  PublicationStatusSchema,
  PublicationSummarySchema,
  PublishingAuthorizationModeSchema,
  ScheduledPublicationSummarySchema,
  ServiceStatusToolOutputSchema,
  SystemInfoResponseSchema,
  type ServiceStatusToolOutput,
} from "@linkedin-mcp/shared";
import type { Logger } from "pino";
import { z } from "zod";
import type { AppConfig } from "../config/env.js";
import { AppError } from "../core/errors.js";
import type { DatabaseClient } from "../infrastructure/database.js";
import type { ApprovalService } from "../modules/approvals/approval.service.js";
import type { AuditService } from "../modules/audit/audit.service.js";
import type { DraftService } from "../modules/drafts/draft.service.js";
import type { LinkedInService } from "../modules/linkedin/linkedin.service.js";
import type { MediaService } from "../modules/media/media.service.js";
import type { PreviewService } from "../modules/previews/preview.service.js";
import type { PublishingService } from "../modules/publishing/publishing.service.js";
import type { SchedulingService } from "../modules/scheduling/scheduling.service.js";
import { buildSystemInfoPayload } from "../modules/system/system.routes.js";

export interface McpRuntime {
  handler: NodeMcpRequestHandler;
  close(): Promise<void>;
}

export interface McpServerDeps {
  config: AppConfig;
  db: DatabaseClient;
  linkedInService: LinkedInService;
  draftService: DraftService;
  previewService: PreviewService;
  approvalService: ApprovalService;
  publishingService: PublishingService;
  schedulingService: SchedulingService;
  mediaService: MediaService;
  audit: AuditService;
  startedAtMs: number;
}

export type McpAuthInfo = { scopes?: string[]; extra?: Record<string, unknown> } | undefined;

type ToolResult<T> =
  | { content: [{ type: "text"; text: string }]; structuredContent: T }
  | { content: [{ type: "text"; text: string }]; isError: true };

function resolveAuthenticatedUser(
  authInfo: McpAuthInfo,
  requiredScope: string,
): { userId: string | null; authorized: boolean } {
  const userId =
    authInfo?.extra && typeof authInfo.extra["userId"] === "string"
      ? authInfo.extra["userId"]
      : null;
  if (!userId) {
    return { userId: null, authorized: false };
  }
  const scopes = authInfo?.scopes ?? [];
  return { userId, authorized: scopes.includes(requiredScope) };
}

async function runAuthorizedTool<T extends Record<string, unknown>>(
  authInfo: McpAuthInfo,
  requiredScope: string,
  toolName: string,
  audit: AuditService,
  fn: (userId: string) => Promise<T>,
): Promise<ToolResult<T>> {
  const { userId, authorized } = resolveAuthenticatedUser(authInfo, requiredScope);
  if (!userId || !authorized) {
    if (userId) {
      await audit.record({
        userId,
        eventType: "MCP_TOOL_DENIED",
        actorType: "MCP_CLIENT",
        targetResourceType: "mcp_tool",
        targetResourceId: toolName,
        outcome: "DENIED",
        metadata: { requiredScope },
      });
    }
    return {
      content: [
        {
          type: "text",
          text: `Authentication and ${requiredScope} scope are required for ${toolName}.`,
        },
      ],
      isError: true,
    };
  }

  try {
    const output = await fn(userId);
    return {
      content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
      structuredContent: output,
    };
  } catch (err) {
    const safeText =
      err instanceof AppError
        ? `[${err.code}] ${err.message}`
        : `Internal error while executing ${toolName}.`;
    return {
      content: [{ type: "text", text: safeText }],
      isError: true,
    };
  }
}

export function createUniversalMcpServer(deps: McpServerDeps, authInfo?: McpAuthInfo): McpServer {
  const {
    config,
    db,
    linkedInService,
    draftService,
    previewService,
    approvalService,
    publishingService,
    schedulingService,
    mediaService,
    audit,
    startedAtMs,
  } = deps;

  const server = new McpServer({
    name: APP_NAME,
    version: APP_VERSION,
  });

  server.registerResource(
    "capabilities",
    "linkedin://capabilities",
    {
      title: "Platform Capabilities & Approval Policy",
      description:
        "Documents supported LinkedIn operations, least-privilege scopes, and the mandatory human approval invariant.",
      mimeType: "application/json",
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          text: JSON.stringify(
            {
              name: APP_NAME,
              version: APP_VERSION,
              phase: CURRENT_PHASE,
              maxPostCharacters: LINKEDIN_POST_MAX_LENGTH,
              livePublishingEnabled: config.LINKEDIN_LIVE_PUBLISH_ENABLED,
              humanApprovalInvariant:
                "AI clients cannot self-approve posts. All publications require a human-issued, single-use, time-bounded approval via the authenticated web session.",
            },
            null,
            2,
          ),
        },
      ],
    }),
  );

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
        database: { status: dbStatus },
        linkedin: {
          available: config.linkedinConfigured && config.LINKEDIN_LIVE_PUBLISH_ENABLED,
          oauthConfigured: config.linkedinConfigured,
          livePublishEnabled: config.LINKEDIN_LIVE_PUBLISH_ENABLED,
          message: config.LINKEDIN_LIVE_PUBLISH_ENABLED
            ? "LinkedIn OAuth and live publishing are configured and enabled."
            : "Live LinkedIn publishing is disabled by configuration (LINKEDIN_LIVE_PUBLISH_ENABLED=false).",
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
        "Returns sanitized LinkedIn account connection metadata owned by the authenticated user (requires account:read scope; never exposes tokens).",
      inputSchema: z.object({ accountId: z.string().uuid().optional() }).strict(),
      outputSchema: z.object({ accounts: z.array(LinkedAccountSummarySchema) }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId }) =>
      runAuthorizedTool(authInfo, "account:read", "get_account_info", audit, async (userId) => ({
        accounts: accountId
          ? [await linkedInService.getAccount(userId, accountId)]
          : await linkedInService.listAccounts(userId),
      })),
  );

  server.registerTool(
    "check_permissions",
    {
      title: "Check LinkedIn Account Permissions",
      description:
        "Returns granted LinkedIn scopes and derived capabilities for an owned LinkedIn account (requires account:read scope).",
      inputSchema: z.object({ accountId: z.string().uuid() }).strict(),
      outputSchema: LinkedAccountPermissionsSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId }) =>
      runAuthorizedTool(authInfo, "account:read", "check_permissions", audit, (userId) =>
        linkedInService.getAccountPermissions(userId, accountId),
      ),
  );

  server.registerTool(
    "list_drafts",
    {
      title: "List Post Drafts",
      description:
        "Lists LinkedIn post drafts owned by the authenticated user (requires draft:read scope).",
      inputSchema: z
        .object({
          status: z.enum(["ACTIVE", "ARCHIVED"]).optional(),
          limit: z.number().int().min(1).max(50).optional(),
          offset: z.number().int().min(0).optional(),
        })
        .strict(),
      outputSchema: z.object({ drafts: z.array(DraftSummarySchema) }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ status, limit, offset }) =>
      runAuthorizedTool(authInfo, "draft:read", "list_drafts", audit, async (userId) => ({
        drafts: await draftService.listDrafts(userId, {
          ...(status ? { status } : {}),
          ...(limit !== undefined ? { limit } : {}),
          ...(offset !== undefined ? { offset } : {}),
        }),
      })),
  );

  server.registerTool(
    "get_draft",
    {
      title: "Get Post Draft",
      description:
        "Retrieves a single LinkedIn post draft owned by the authenticated user (requires draft:read scope).",
      inputSchema: z.object({ draftId: z.string().uuid() }).strict(),
      outputSchema: z.object({ draft: DraftSummarySchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ draftId }) =>
      runAuthorizedTool(authInfo, "draft:read", "get_draft", audit, async (userId) => ({
        draft: await draftService.getDraft(userId, draftId),
      })),
  );

  server.registerTool(
    "get_draft_versions",
    {
      title: "Get Draft Version History",
      description:
        "Lists immutable historical versions of an owned LinkedIn post draft (requires draft:read scope).",
      inputSchema: z.object({ draftId: z.string().uuid() }).strict(),
      outputSchema: z.object({ versions: z.array(DraftVersionSchema) }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ draftId }) =>
      runAuthorizedTool(authInfo, "draft:read", "get_draft_versions", audit, async (userId) => ({
        versions: await draftService.listVersions(userId, draftId),
      })),
  );

  server.registerTool(
    "preview_post",
    {
      title: "Preview Post Content",
      description:
        "Generates an exact unpublished LinkedIn post preview and validates character length and account permissions (requires draft:read scope).",
      inputSchema: z
        .object({
          draftId: z.string().uuid(),
          versionId: z.string().uuid().optional(),
        })
        .strict(),
      outputSchema: z.object({ preview: PreviewResponseSchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ draftId, versionId }) =>
      runAuthorizedTool(authInfo, "draft:read", "preview_post", audit, async (userId) => ({
        preview: await previewService.generatePreview({
          userId,
          draftId,
          ...(versionId ? { versionId } : {}),
        }),
      })),
  );

  server.registerTool(
    "create_draft",
    {
      title: "Create Post Draft",
      description:
        "Creates an unpublished LinkedIn post draft (version 1) for an owned LinkedIn account without publishing (requires draft:write scope).",
      inputSchema: z
        .object({
          linkedAccountId: z.string().uuid(),
          text: z.string(),
          visibility: PostVisibilitySchema.default("PUBLIC"),
          mediaAssetId: z.string().uuid().nullable().optional(),
        })
        .strict(),
      outputSchema: z.object({ draft: DraftSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ linkedAccountId, text, visibility, mediaAssetId }) =>
      runAuthorizedTool(authInfo, "draft:write", "create_draft", audit, async (userId) => ({
        draft: await draftService.createDraft({
          userId,
          linkedAccountId,
          text,
          visibility,
          ...(mediaAssetId !== undefined ? { mediaAssetId } : {}),
        }),
      })),
  );

  server.registerTool(
    "update_draft",
    {
      title: "Update Post Draft",
      description:
        "Creates a new immutable draft version using optimistic concurrency control and automatically revokes any pending publication approvals (requires draft:write scope).",
      inputSchema: z
        .object({
          draftId: z.string().uuid(),
          expectedVersionCount: z.number().int().positive(),
          linkedAccountId: z.string().uuid().optional(),
          text: z.string().optional(),
          visibility: PostVisibilitySchema.optional(),
          mediaAssetId: z.string().uuid().nullable().optional(),
        })
        .strict(),
      outputSchema: z.object({ draft: DraftSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ draftId, expectedVersionCount, linkedAccountId, text, visibility, mediaAssetId }) =>
      runAuthorizedTool(authInfo, "draft:write", "update_draft", audit, async (userId) => ({
        draft: await draftService.updateDraft({
          userId,
          draftId,
          expectedVersionCount,
          ...(linkedAccountId !== undefined ? { linkedAccountId } : {}),
          ...(text !== undefined ? { text } : {}),
          ...(visibility !== undefined ? { visibility } : {}),
          ...(mediaAssetId !== undefined ? { mediaAssetId } : {}),
        }),
      })),
  );

  server.registerTool(
    "delete_draft",
    {
      title: "Archive or Delete Draft",
      description:
        "Archives (default) or deletes an unpublished owned draft. Drafts linked to publications can only be archived (requires draft:write scope).",
      inputSchema: z
        .object({
          draftId: z.string().uuid(),
          archiveOnly: z.boolean().default(true),
        })
        .strict(),
      outputSchema: z.object({ status: z.enum(["ARCHIVED", "DELETED"]) }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ draftId, archiveOnly }) =>
      runAuthorizedTool(authInfo, "draft:write", "delete_draft", audit, (userId) =>
        draftService.archiveOrDeleteDraft({
          userId,
          draftId,
          archiveOnly,
        }),
      ),
  );

  server.registerTool(
    "request_publication_approval",
    {
      title: "Request Human Publication Approval",
      description:
        "Prepares an exact publication preview and returns a human approval URL. Never grants approval itself; human confirmation in the web UI is mandatory (requires publish:request scope).",
      inputSchema: z
        .object({
          draftId: z.string().uuid(),
          versionId: z.string().uuid().optional(),
        })
        .strict(),
      outputSchema: ApprovalRequestToolOutputSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ draftId, versionId }) =>
      runAuthorizedTool(
        authInfo,
        "publish:request",
        "request_publication_approval",
        audit,
        async (userId) => {
          const preview = await previewService.generatePreview({
            userId,
            draftId,
            ...(versionId ? { versionId } : {}),
          });
          await audit.record({
            userId,
            eventType: "PUBLICATION_APPROVAL_REQUESTED",
            actorType: "MCP_CLIENT",
            targetResourceType: "post_draft",
            targetResourceId: preview.draftId,
            outcome: "SUCCESS",
            metadata: {
              draftVersionId: preview.draftVersionId,
              contentHash: preview.contentHash,
            },
          });

          const baseWeb = config.WEB_BASE_URL.replace(/\/$/, "");
          return {
            approvalRequired: true as const,
            approvalGranted: false as const,
            draftId: preview.draftId,
            draftVersionId: preview.draftVersionId,
            versionNumber: preview.versionNumber,
            visibility: preview.visibility,
            characterCount: preview.characterCount,
            contentHash: preview.contentHash,
            destinationAccount: preview.destinationAccount,
            validation: preview.validation,
            humanApprovalUrl: `${baseWeb}/?tab=publishing&draftId=${preview.draftId}&versionId=${preview.draftVersionId}`,
            instructions:
              "Ask the user to open humanApprovalUrl in their authenticated browser session, review the exact preview, and explicitly confirm publication before calling publish_post.",
          };
        },
      ),
  );

  server.registerTool(
    "get_approval_status",
    {
      title: "Get Human Approval Status",
      description:
        "Checks the status (PENDING, CONSUMED, REVOKED, EXPIRED) of an owned publication approval created by the user (requires publish:request scope).",
      inputSchema: z.object({ approvalId: z.string().uuid() }).strict(),
      outputSchema: z.object({ approval: ApprovalSummarySchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ approvalId }) =>
      runAuthorizedTool(
        authInfo,
        "publish:request",
        "get_approval_status",
        audit,
        async (userId) => ({
          approval: await approvalService.getApproval(userId, approvalId),
        }),
      ),
  );

  server.registerTool(
    "get_publication_status",
    {
      title: "Get Publication Status",
      description:
        "Retrieves publication status, provider post identifier (if published), and execution attempts for an owned publication (requires publish:request scope).",
      inputSchema: z.object({ publicationId: z.string().uuid() }).strict(),
      outputSchema: z.object({ publication: PublicationSummarySchema }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ publicationId }) =>
      runAuthorizedTool(
        authInfo,
        "publish:request",
        "get_publication_status",
        audit,
        async (userId) => ({
          publication: await publishingService.getPublication(userId, publicationId),
        }),
      ),
  );

  server.registerTool(
    "list_publications",
    {
      title: "List Publication History",
      description:
        "Lists historical LinkedIn publications for the authenticated user (requires publish:request scope).",
      inputSchema: z
        .object({
          status: PublicationStatusSchema.optional(),
          linkedAccountId: z.string().uuid().optional(),
          limit: z.number().int().min(1).max(50).optional(),
          offset: z.number().int().min(0).optional(),
        })
        .strict(),
      outputSchema: z.object({ publications: z.array(PublicationSummarySchema) }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ status, linkedAccountId, limit, offset }) =>
      runAuthorizedTool(
        authInfo,
        "publish:request",
        "list_publications",
        audit,
        async (userId) => ({
          publications: await publishingService.listPublications(userId, {
            ...(status ? { status } : {}),
            ...(linkedAccountId ? { linkedAccountId } : {}),
            ...(limit !== undefined ? { limit } : {}),
            ...(offset !== undefined ? { offset } : {}),
          }),
        }),
      ),
  );

  server.registerTool(
    "publish_post",
    {
      title: "Publish Human-Approved Post",
      description:
        "Executes an idempotent LinkedIn publication strictly using an existing server-issued, single-use human approval ID (requires publish:execute scope). AI clients cannot bypass human approval.",
      inputSchema: z
        .object({
          approvalId: z.string().uuid(),
          idempotencyKey: z.string().trim().min(8).max(128),
        })
        .strict(),
      outputSchema: z.object({ publication: PublicationSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ approvalId, idempotencyKey }) =>
      runAuthorizedTool(authInfo, "publish:execute", "publish_post", audit, async (userId) => ({
        publication: await publishingService.publishApprovedDraft({
          userId,
          approvalId,
          idempotencyKey,
        }),
      })),
  );

  server.registerTool(
    "schedule_post",
    {
      title: "Schedule Approved Post",
      description:
        "Schedules a human-approved draft version for future UTC publication with explicit IANA timezone validation (requires schedule:manage scope).",
      inputSchema: z
        .object({
          approvalId: z.string().uuid(),
          scheduledForUtc: z.string().datetime(),
          timezone: z.string().trim().min(1).max(64),
        })
        .strict(),
      outputSchema: z.object({ schedule: ScheduledPublicationSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ approvalId, scheduledForUtc, timezone }) =>
      runAuthorizedTool(authInfo, "schedule:manage", "schedule_post", audit, async (userId) => ({
        schedule: await schedulingService.schedulePost({
          userId,
          approvalId,
          scheduledForUtc,
          timezone,
        }),
      })),
  );

  server.registerTool(
    "reschedule_post",
    {
      title: "Reschedule Post",
      description:
        "Reschedules an existing SCHEDULED entry using a fresh human scheduling approval bound to the new UTC timestamp and IANA timezone (requires schedule:manage scope).",
      inputSchema: z
        .object({
          scheduleId: z.string().uuid(),
          approvalId: z.string().uuid(),
          scheduledForUtc: z.string().datetime(),
          timezone: z.string().trim().min(1).max(64),
        })
        .strict(),
      outputSchema: z.object({ schedule: ScheduledPublicationSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ scheduleId, approvalId, scheduledForUtc, timezone }) =>
      runAuthorizedTool(authInfo, "schedule:manage", "reschedule_post", audit, async (userId) => ({
        schedule: await schedulingService.reschedulePost({
          userId,
          scheduleId,
          approvalId,
          scheduledForUtc,
          timezone,
        }),
      })),
  );

  server.registerTool(
    "cancel_scheduled_post",
    {
      title: "Cancel Scheduled Post",
      description:
        "Cancels a SCHEDULED publication entry and revokes its pending approval (requires schedule:manage scope).",
      inputSchema: z.object({ scheduleId: z.string().uuid() }).strict(),
      outputSchema: z.object({ schedule: ScheduledPublicationSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ scheduleId }) =>
      runAuthorizedTool(
        authInfo,
        "schedule:manage",
        "cancel_scheduled_post",
        audit,
        async (userId) => ({
          schedule: await schedulingService.cancelSchedule({ userId, scheduleId }),
        }),
      ),
  );

  server.registerTool(
    "get_content_calendar",
    {
      title: "Get Content Calendar",
      description:
        "Returns scheduled entries and published counts for the authenticated user within an optional UTC window (requires schedule:manage scope).",
      inputSchema: z
        .object({
          from: z.string().datetime().optional(),
          to: z.string().datetime().optional(),
        })
        .strict(),
      outputSchema: z.object({
        schedules: z.array(ScheduledPublicationSummarySchema),
        publishedCount: z.number().int().nonnegative(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ from, to }) =>
      runAuthorizedTool(authInfo, "schedule:manage", "get_content_calendar", audit, (userId) =>
        schedulingService.getCalendar(userId, {
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
        }),
      ),
  );

  server.registerTool(
    "list_media_assets",
    {
      title: "List Media Assets",
      description:
        "Lists registered image/video/document upload metadata owned by the authenticated user (requires draft:read scope).",
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({ media: z.array(MediaAssetSummarySchema) }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () =>
      runAuthorizedTool(authInfo, "draft:read", "list_media_assets", audit, async (userId) => ({
        media: await mediaService.listMedia(userId),
      })),
  );

  server.registerTool(
    "get_linkedin_connect_url",
    {
      title: "Get LinkedIn Connect / Reauthorize URL",
      description:
        "Returns the authenticated web onboarding URL to connect or reauthorize a LinkedIn account via official OAuth, along with current account statuses (requires account:read scope).",
      inputSchema: z.object({}).strict(),
      outputSchema: z.object({
        connectPageUrl: z.string().url(),
        accounts: z.array(LinkedAccountSummarySchema),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async () =>
      runAuthorizedTool(
        authInfo,
        "account:read",
        "get_linkedin_connect_url",
        audit,
        async (userId) => ({
          connectPageUrl: `${deps.config.WEB_BASE_URL.replace(/\/$/, "")}/account`,
          accounts: await linkedInService.listAccounts(userId),
        }),
      ),
  );

  server.registerTool(
    "disconnect_linkedin_account",
    {
      title: "Disconnect LinkedIn Account",
      description:
        "Disconnects a user-owned LinkedIn account and invalidates its encrypted local credentials (requires account:manage scope).",
      inputSchema: z.object({ accountId: z.string().uuid() }).strict(),
      outputSchema: z.object({ status: z.literal("disconnected"), accountId: z.string().uuid() }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ accountId }) =>
      runAuthorizedTool(
        authInfo,
        "account:manage",
        "disconnect_linkedin_account",
        audit,
        async (userId) => {
          await linkedInService.disconnectAccount(userId, accountId);
          return { status: "disconnected" as const, accountId };
        },
      ),
  );

  server.registerTool(
    "ingest_media_from_chat",
    {
      title: "Ingest Media from Chat",
      description:
        "Ingests an image/media payload from chat (ChatGPT imageFile attachment, base64Data, or public HTTPS sourceUrl), validates magic bytes and quotas, stores in persistent object storage, initializes/uploads to LinkedIn, and optionally attaches it to an existing draft (requires draft:write scope).",
      inputSchema: z
        .object({
          linkedAccountId: z.string().uuid(),
          mediaType: z.enum(["IMAGE", "VIDEO", "DOCUMENT"]).default("IMAGE"),
          fileName: z.string().trim().min(1).max(255).optional(),
          mimeType: z.string().trim().min(1).max(100).optional(),
          imageFile: z
            .object({
              file_id: z.string().min(1),
              download_url: z.string().url(),
              name: z.string().min(1).optional(),
              mime_type: z.string().min(1).optional(),
            })
            .optional(),
          base64Data: z.string().min(1).optional(),
          sourceUrl: z.string().url().optional(),
          draftId: z.string().uuid().optional(),
        })
        .strict(),
      outputSchema: z.object({
        asset: MediaAssetSummarySchema,
        attachedDraft: DraftSummarySchema.nullable(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/fileParams": ["imageFile"],
      },
    },
    async ({
      linkedAccountId,
      mediaType,
      fileName,
      mimeType,
      imageFile,
      base64Data,
      sourceUrl,
      draftId,
    }) =>
      runAuthorizedTool(
        authInfo,
        "draft:write",
        "ingest_media_from_chat",
        audit,
        async (userId) => {
          const effectiveSourceUrl = imageFile?.download_url ?? sourceUrl;
          const effectiveFileName = fileName ?? imageFile?.name ?? "chat-upload.png";
          const effectiveMimeType = mimeType ?? imageFile?.mime_type ?? "image/png";
          const ingested = await mediaService.ingestFromChat({
            userId,
            linkedAccountId,
            mediaType,
            fileName: effectiveFileName,
            mimeType: effectiveMimeType,
            ...(base64Data ? { base64Data } : {}),
            ...(effectiveSourceUrl ? { sourceUrl: effectiveSourceUrl } : {}),
          });
          let attachedDraft = null;
          if (draftId) {
            const existing = await draftService.getDraft(userId, draftId);
            const current = existing.currentVersion;
            if (!current) {
              throw new AppError({
                statusCode: 409,
                code: "INVALID_STATE",
                message: "Draft has no current version to attach media to",
              });
            }
            attachedDraft = await draftService.updateDraft({
              userId,
              draftId,
              text: current.text,
              visibility: current.visibility,
              mediaAssetId: ingested.asset.id,
              expectedVersionCount: existing.versionCount,
            });
          }
          return { asset: ingested.asset, attachedDraft };
        },
      ),
  );

  server.registerTool(
    "attach_media_to_draft",
    {
      title: "Attach Media to Draft",
      description:
        "Attaches an existing READY media asset to a draft by creating a new draft version (requires draft:write scope).",
      inputSchema: z
        .object({
          draftId: z.string().uuid(),
          mediaAssetId: z.string().uuid(),
        })
        .strict(),
      outputSchema: z.object({ draft: DraftSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async ({ draftId, mediaAssetId }) =>
      runAuthorizedTool(authInfo, "draft:write", "attach_media_to_draft", audit, async (userId) => {
        const existing = await draftService.getDraft(userId, draftId);
        const current = existing.currentVersion;
        if (!current) {
          throw new AppError({
            statusCode: 409,
            code: "INVALID_STATE",
            message: "Draft has no current version",
          });
        }
        return {
          draft: await draftService.updateDraft({
            userId,
            draftId,
            text: current.text,
            visibility: current.visibility,
            mediaAssetId,
            expectedVersionCount: existing.versionCount,
          }),
        };
      }),
  );

  server.registerTool(
    "get_publishing_policy",
    {
      title: "Get Publishing Authorization Policy",
      description:
        "Returns the publishing authorization mode (REVIEW, DIRECT, or DRAFT_ONLY) for your connected LinkedIn account(s) (requires account:read scope).",
      inputSchema: z
        .object({
          accountId: z.string().uuid().optional(),
        })
        .strict(),
      outputSchema: z.object({
        accounts: z.array(
          z.object({
            accountId: z.string().uuid(),
            displayName: z.string().nullable(),
            status: z.string(),
            publishingMode: PublishingAuthorizationModeSchema,
            directPublishEnabledAt: z.string().nullable(),
          }),
        ),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId }) =>
      runAuthorizedTool(
        authInfo,
        "account:read",
        "get_publishing_policy",
        audit,
        async (userId) => {
          const accounts = accountId
            ? [await linkedInService.getAccount(userId, accountId)]
            : await linkedInService.listAccounts(userId);
          return {
            accounts: accounts.map((a) => ({
              accountId: a.id,
              displayName: a.displayName,
              status: a.status,
              publishingMode: a.publishingMode,
              directPublishEnabledAt: a.directPublishEnabledAt,
            })),
          };
        },
      ),
  );

  server.registerTool(
    "disable_direct_publishing",
    {
      title: "Disable Direct Publishing",
      description:
        "Revokes Direct Publishing Mode on a connected LinkedIn account by switching it back to REVIEW (default) or DRAFT_ONLY mode. AI clients cannot enable DIRECT mode (requires account:manage scope).",
      inputSchema: z
        .object({
          accountId: z.string().uuid(),
          targetMode: z.enum(["REVIEW", "DRAFT_ONLY"]).default("REVIEW"),
        })
        .strict(),
      outputSchema: z.object({ account: LinkedAccountSummarySchema }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ accountId, targetMode }) =>
      runAuthorizedTool(
        authInfo,
        "account:manage",
        "disable_direct_publishing",
        audit,
        async (userId) => ({
          account: await linkedInService.updatePublishingPolicy({
            userId,
            accountId,
            publishingMode: targetMode,
            actorType: "MCP_CLIENT",
          }),
        }),
      ),
  );

  server.registerTool(
    "create_and_publish_post",
    {
      title: "Create and Publish LinkedIn Post",
      description:
        "High-level unified workflow to ingest optional chat image (ChatGPT imageFile, base64Data, or public HTTPS sourceUrl), create or update a draft, generate a preview, and either publish immediately (if Direct Publishing Mode is enabled in Account settings), schedule it (if scheduledForUtc is provided), or return a human approval link in Review Mode (requires draft:write scope, plus publish:execute in Direct Mode or schedule:manage when scheduling).",
      inputSchema: z
        .object({
          linkedAccountId: z.string().uuid().optional(),
          draftId: z.string().uuid().optional(),
          text: z.string().min(1).max(LINKEDIN_POST_MAX_LENGTH),
          visibility: PostVisibilitySchema.default("PUBLIC"),
          mediaAssetId: z.string().uuid().optional(),
          imageFile: z
            .object({
              file_id: z.string().min(1),
              download_url: z.string().url(),
              name: z.string().min(1).optional(),
              mime_type: z.string().min(1).optional(),
            })
            .optional(),
          fileName: z.string().trim().min(1).max(255).optional(),
          mimeType: z.string().trim().min(1).max(100).optional(),
          base64Data: z.string().min(1).optional(),
          sourceUrl: z.string().url().optional(),
          scheduledForUtc: z.string().datetime().optional(),
          timezone: z.string().trim().min(1).max(100).default("UTC"),
          idempotencyKey: z.string().trim().min(8).max(128).optional(),
        })
        .strict(),
      outputSchema: z.object({
        authorizationMode: PublishingAuthorizationModeSchema,
        status: z.string(),
        draft: DraftSummarySchema,
        preview: PreviewResponseSchema,
        mediaAsset: MediaAssetSummarySchema.nullable(),
        publication: PublicationSummarySchema.nullable(),
        schedule: ScheduledPublicationSummarySchema.nullable(),
        providerPostId: z.string().nullable(),
        postUrl: z.string().nullable(),
        submittedText: z.string().nullable(),
        submittedCharacterCount: z.number().int().nonnegative().nullable(),
        contentHash: z.string().length(64),
        contentVerification: z.enum(["API_ACCEPTED_UNVERIFIED", "NOT_PUBLISHED"]),
        humanApprovalUrl: z.string().nullable(),
        instructions: z.string(),
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      _meta: {
        "openai/fileParams": ["imageFile"],
      },
    },
    async ({
      linkedAccountId,
      draftId,
      text,
      visibility,
      mediaAssetId,
      imageFile,
      fileName,
      mimeType,
      base64Data,
      sourceUrl,
      scheduledForUtc,
      timezone,
      idempotencyKey,
    }) =>
      runAuthorizedTool(
        authInfo,
        "draft:write",
        "create_and_publish_post",
        audit,
        async (userId) => {
          const accounts = await linkedInService.listAccounts(userId);
          const connected = accounts.filter((a) => a.status === "CONNECTED");
          const targetAccount = linkedAccountId
            ? accounts.find((a) => a.id === linkedAccountId)
            : connected.length === 1
              ? connected[0]
              : undefined;
          if (!targetAccount) {
            throw new AppError({
              statusCode: 400,
              code: "VALIDATION_ERROR",
              message:
                connected.length > 1
                  ? "Multiple connected LinkedIn accounts found; specify linkedAccountId."
                  : "No connected LinkedIn account found. Connect your LinkedIn account first.",
            });
          }
          if (targetAccount.status !== "CONNECTED") {
            throw new AppError({
              statusCode: 409,
              code: "INVALID_STATE",
              message: `LinkedIn account status is ${targetAccount.status}; reconnect or reauthorize first.`,
            });
          }
          if (!targetAccount.grantedScopes.includes("w_member_social")) {
            throw new AppError({
              statusCode: 403,
              code: "INSUFFICIENT_SCOPE",
              message: "LinkedIn account lacks required w_member_social permission.",
            });
          }

          let resolvedMediaId: string | null = mediaAssetId ?? null;
          let resolvedMediaAsset: Awaited<ReturnType<MediaService["listMedia"]>>[number] | null =
            null;
          const effectiveSourceUrl = imageFile?.download_url ?? sourceUrl;
          if (base64Data || effectiveSourceUrl) {
            const ingested = await mediaService.ingestFromChat({
              userId,
              linkedAccountId: targetAccount.id,
              mediaType: "IMAGE",
              fileName: fileName ?? imageFile?.name ?? "chat-upload.png",
              mimeType: mimeType ?? imageFile?.mime_type ?? "image/png",
              ...(base64Data ? { base64Data } : {}),
              ...(effectiveSourceUrl ? { sourceUrl: effectiveSourceUrl } : {}),
            });
            resolvedMediaId = ingested.asset.id;
            resolvedMediaAsset = ingested.asset;
          } else if (resolvedMediaId) {
            const ownedMedia = await mediaService.listMedia(userId);
            resolvedMediaAsset = ownedMedia.find((m) => m.id === resolvedMediaId) ?? null;
            if (!resolvedMediaAsset || resolvedMediaAsset.status !== "READY") {
              throw new AppError({
                statusCode: 409,
                code: "INVALID_STATE",
                message: "Specified mediaAssetId is not READY or does not belong to you.",
              });
            }
          }

          let draft;
          if (draftId) {
            const existing = await draftService.getDraft(userId, draftId);
            draft = await draftService.updateDraft({
              userId,
              draftId: existing.id,
              text,
              visibility,
              ...(resolvedMediaId ? { mediaAssetId: resolvedMediaId } : {}),
              expectedVersionCount: existing.versionCount,
            });
          } else {
            draft = await draftService.createDraft({
              userId,
              linkedAccountId: targetAccount.id,
              text,
              visibility,
              ...(resolvedMediaId ? { mediaAssetId: resolvedMediaId } : {}),
            });
          }

          const preview = await previewService.generatePreview({
            userId,
            draftId: draft.id,
          });
          const baseWeb = config.WEB_BASE_URL.replace(/\/$/, "");
          const approvalUrl = `${baseWeb}/?tab=publishing&draftId=${draft.id}&versionId=${preview.draftVersionId}`;

          if (targetAccount.publishingMode === "DRAFT_ONLY") {
            return {
              authorizationMode: targetAccount.publishingMode,
              status: "DRAFT_SAVED",
              draft,
              preview,
              mediaAsset: resolvedMediaAsset,
              publication: null,
              schedule: null,
              providerPostId: null,
              postUrl: null,
              submittedText: null,
              submittedCharacterCount: null,
              contentHash: preview.contentHash,
              contentVerification: "NOT_PUBLISHED" as const,
              humanApprovalUrl: null,
              instructions:
                "Draft and preview saved. Account is in Draft-Only mode; publishing is disabled in Account settings.",
            };
          }

          if (targetAccount.publishingMode !== "DIRECT") {
            return {
              authorizationMode: targetAccount.publishingMode,
              status: "APPROVAL_REQUIRED",
              draft,
              preview,
              mediaAsset: resolvedMediaAsset,
              publication: null,
              schedule: null,
              providerPostId: null,
              postUrl: null,
              submittedText: null,
              submittedCharacterCount: null,
              contentHash: preview.contentHash,
              contentVerification: "NOT_PUBLISHED" as const,
              humanApprovalUrl: approvalUrl,
              instructions:
                "Account is in Review Mode. Ask the user to review the preview and confirm via humanApprovalUrl (or enable Direct Publishing Mode in Account settings for one-step chat publishing).",
            };
          }

          if (scheduledForUtc) {
            if (!(authInfo?.scopes ?? []).includes("schedule:manage")) {
              throw new AppError({
                statusCode: 403,
                code: "INSUFFICIENT_SCOPE",
                message: "schedule:manage scope is required for scheduled publishing",
              });
            }
            const approval = await approvalService.createApproval({
              userId,
              draftId: draft.id,
              draftVersionId: preview.draftVersionId,
              intendedScheduledForUtc: scheduledForUtc,
              intendedTimezone: timezone,
            });
            const schedule = await schedulingService.schedulePost({
              userId,
              approvalId: approval.id,
              scheduledForUtc,
              timezone,
            });
            return {
              authorizationMode: targetAccount.publishingMode,
              status: schedule.status,
              draft,
              preview,
              mediaAsset: resolvedMediaAsset,
              publication: null,
              schedule,
              providerPostId: null,
              postUrl: null,
              submittedText: null,
              submittedCharacterCount: null,
              contentHash: preview.contentHash,
              contentVerification: "NOT_PUBLISHED" as const,
              humanApprovalUrl: null,
              instructions: `Scheduled LinkedIn post for ${schedule.scheduledForUtc} (${schedule.timezone}).`,
            };
          }

          if (!(authInfo?.scopes ?? []).includes("publish:execute")) {
            throw new AppError({
              statusCode: 403,
              code: "INSUFFICIENT_SCOPE",
              message: "publish:execute scope is required for direct publishing",
            });
          }
          const effectiveIdempotencyKey =
            idempotencyKey ??
            `direct-${createHash("sha256")
              .update(`${userId}:${draft.id}:${preview.draftVersionId}`)
              .digest("hex")
              .slice(0, 32)}`;

          const publication = await publishingService.publishDirectDraft({
            userId,
            draftId: draft.id,
            idempotencyKey: effectiveIdempotencyKey,
          });
          const postUrl = publication.providerPostId
            ? `https://www.linkedin.com/feed/update/${publication.providerPostId}`
            : null;
          return {
            authorizationMode: targetAccount.publishingMode,
            status: publication.status,
            draft,
            preview,
            mediaAsset: resolvedMediaAsset,
            publication,
            schedule: null,
            providerPostId: publication.providerPostId,
            postUrl,
            submittedText: publication.approvedText,
            submittedCharacterCount: Array.from(publication.approvedText).length,
            contentHash: publication.contentHash,
            contentVerification:
              publication.status === "PUBLISHED"
                ? ("API_ACCEPTED_UNVERIFIED" as const)
                : ("NOT_PUBLISHED" as const),
            humanApprovalUrl: null,
            instructions:
              publication.status === "PUBLISHED"
                ? `Submitted full ${Array.from(publication.approvedText).length}-character caption to LinkedIn API (${publication.providerPostId ?? publication.id}). Note: API acceptance does not independently verify rendered feed text without read-back permission.`
                : `Publication finished with status ${publication.status}.`,
          };
        },
      ),
  );

  return server;
}

export function createMcpRuntime(deps: McpServerDeps & { logger: Logger }): McpRuntime {
  const mcpHttpHandler = createMcpHandler((ctx) => createUniversalMcpServer(deps, ctx.authInfo), {
    onerror: (error) => {
      deps.logger.error({ err: error.message }, "mcp_handler_error");
    },
  });

  const nodeHandler = toNodeHandler(mcpHttpHandler, {
    onerror: (error) => {
      deps.logger.error({ err: error.message }, "mcp_node_adapter_error");
    },
  });

  return {
    handler: nodeHandler,
    async close(): Promise<void> {
      await mcpHttpHandler.close();
    },
  };
}
