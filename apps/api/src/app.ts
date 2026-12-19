import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getOAuthProtectedResourceMetadataUrl,
  hostHeaderValidation,
  originValidation,
  requireBearerAuth,
} from "@modelcontextprotocol/express";
import cookieParser from "cookie-parser";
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
import { createApprovalRouter } from "./modules/approvals/approval.routes.js";
import {
  createApprovalService,
  type ApprovalService,
} from "./modules/approvals/approval.service.js";
import { createAuditService } from "./modules/audit/audit.service.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createAuthService, type AuthService } from "./modules/auth/auth.service.js";
import {
  createGoogleOidcProvider,
  type GoogleOidcProvider,
} from "./modules/auth/googleOidcProvider.js";
import {
  createEmailDeliveryAdapter,
  type EmailDeliveryAdapter,
} from "./modules/auth/emailAdapter.js";
import { createDraftRouter } from "./modules/drafts/draft.routes.js";
import { createDraftService, type DraftService } from "./modules/drafts/draft.service.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { createLinkedInRouter } from "./modules/linkedin/linkedin.routes.js";
import {
  createLinkedInService,
  type LinkedInService,
} from "./modules/linkedin/linkedin.service.js";
import {
  createLinkedInProviderAdapter,
  type LinkedInProviderAdapter,
} from "./modules/linkedin/linkedinProvider.js";
import {
  createLinkedInPublishingProvider,
  type LinkedInPublishingProvider,
} from "./modules/linkedin/linkedinPublishingProvider.js";
import { createOAuth21Router } from "./modules/oauth21/oauth21.routes.js";
import { createOAuth21Service, type OAuth21Service } from "./modules/oauth21/oauth21.service.js";
import { createPreviewRouter } from "./modules/previews/preview.routes.js";
import { createPreviewService, type PreviewService } from "./modules/previews/preview.service.js";
import { createPublishingRouter } from "./modules/publishing/publishing.routes.js";
import {
  createPublishingService,
  type PublishingService,
} from "./modules/publishing/publishing.service.js";
import {
  createLiveMediaProvider,
  createMediaService,
  type LinkedInMediaProvider,
  type MediaService,
} from "./modules/media/media.service.js";
import { createObjectStorageAdapter } from "./modules/media/objectStorage.js";
import { createMediaRouter } from "./modules/media/media.routes.js";
import { createSchedulingRouter } from "./modules/scheduling/scheduling.routes.js";
import {
  createSchedulingService,
  type SchedulingService,
} from "./modules/scheduling/scheduling.service.js";
import { buildOpenApiDocument } from "./modules/system/interoperability.js";
import { createSystemRouter } from "./modules/system/system.routes.js";
import { createCredentialVault } from "./security/credentialVault.js";

export interface AppInstance {
  app: Express;
  mcpRuntime: McpRuntime;
  authService: AuthService;
  linkedInService: LinkedInService;
  oauth21Service: OAuth21Service;
  draftService: DraftService;
  previewService: PreviewService;
  approvalService: ApprovalService;
  publishingService: PublishingService;
  schedulingService: SchedulingService;
  mediaService: MediaService;
  emailAdapter: EmailDeliveryAdapter;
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
  linkedInProvider?: LinkedInProviderAdapter;
  linkedInPublishingProvider?: LinkedInPublishingProvider;
  linkedInMediaProvider?: LinkedInMediaProvider;
  emailAdapter?: EmailDeliveryAdapter;
  googleOidcProvider?: GoogleOidcProvider;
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
          // OAuth /oauth/authorize POST form redirects 302 to external AI client redirect_uris.
          formAction: null,
        },
      },
    }),
  );

  const corsMiddleware = cors({
    origin: (origin, callback) => {
      if (!origin || config.CORS_ALLOWED_ORIGINS.includes(origin)) {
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
  });

  app.use((req, res, next) => {
    // Browser OAuth consent form submissions are protected by session + CSRF _csrf token;
    // allow same-origin/privacy-null browser form posts on /oauth/authorize.
    if (req.path === "/oauth/authorize") {
      next();
      return;
    }
    corsMiddleware(req, res, next);
  });

  app.use(
    rateLimit({
      windowMs: config.RATE_LIMIT_WINDOW_MS,
      max: config.RATE_LIMIT_MAX_REQUESTS,
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => req.path === "/health/live",
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: config.BODY_SIZE_LIMIT }));
  app.use(express.urlencoded({ extended: false, limit: config.BODY_SIZE_LIMIT }));

  const audit = createAuditService(db.prisma);
  const emailAdapter =
    options.emailAdapter ??
    createEmailDeliveryAdapter(config.EMAIL_DELIVERY_MODE, {
      webhookUrl: config.EMAIL_WEBHOOK_URL,
      webhookToken: config.EMAIL_WEBHOOK_TOKEN,
      fromAddress: config.EMAIL_FROM,
      smtpHost: config.SMTP_HOST,
      smtpPort: config.SMTP_PORT,
      smtpSecure: config.SMTP_SECURE,
      smtpUser: config.SMTP_USER,
      smtpPass: config.SMTP_PASS,
      timeoutMs: config.EMAIL_TIMEOUT_MS,
      maxRetries: config.EMAIL_MAX_RETRIES,
    });
  const vault = createCredentialVault({
    keyBase64: config.CREDENTIAL_ENCRYPTION_KEY,
    keyVersion: config.CREDENTIAL_ENCRYPTION_KEY_VERSION,
  });
  const provider = options.linkedInProvider ?? createLinkedInProviderAdapter();

  const googleProvider = options.googleOidcProvider ?? createGoogleOidcProvider(config);

  const authService = createAuthService({
    prisma: db.prisma,
    config,
    audit,
    emailAdapter,
    googleProvider,
  });
  const linkedInService = createLinkedInService({
    prisma: db.prisma,
    config,
    vault,
    provider,
    audit,
  });
  const oauth21Service = createOAuth21Service({
    prisma: db.prisma,
    config,
    vault,
    audit,
  });
  const publishingProvider =
    options.linkedInPublishingProvider ?? createLinkedInPublishingProvider();
  const draftService = createDraftService({ prisma: db.prisma, audit });
  const previewService = createPreviewService({ prisma: db.prisma, audit });
  const approvalService = createApprovalService({ prisma: db.prisma, config, audit });
  const publishingService = createPublishingService({
    prisma: db.prisma,
    config,
    vault,
    publishingProvider,
    audit,
  });
  const schedulingService = createSchedulingService({
    prisma: db.prisma,
    publishingService,
    audit,
  });
  const objectStorage = createObjectStorageAdapter({
    endpoint: config.OBJECT_STORAGE_ENDPOINT,
    bucket: config.OBJECT_STORAGE_BUCKET,
    region: config.OBJECT_STORAGE_REGION,
    accessKeyId: config.OBJECT_STORAGE_ACCESS_KEY_ID,
    secretAccessKey: config.OBJECT_STORAGE_SECRET_ACCESS_KEY,
  });
  const mediaService = createMediaService({
    prisma: db.prisma,
    config,
    mediaProvider: options.linkedInMediaProvider ?? createLiveMediaProvider(),
    vault,
    objectStorage,
    audit,
  });

  // Infrastructure, Auth, LinkedIn OAuth & OAuth 2.1 Discovery/Endpoints
  app.use("/health", createHealthRouter(db));
  app.use("/api/v1/system", createSystemRouter(config, db));
  app.get("/api/v1/openapi.json", (_req, res) => {
    res.status(200).json(buildOpenApiDocument(config));
  });
  app.use("/api/v1/auth", createAuthRouter(authService, config));
  app.use(
    "/api/v1/linkedin",
    createLinkedInRouter(linkedInService, authService, config.WEB_BASE_URL),
  );
  app.use("/api/v1/drafts", createDraftRouter(draftService, authService));
  app.use("/api/v1/drafts", createPreviewRouter(previewService, authService));
  app.use("/api/v1", createApprovalRouter(approvalService, authService));
  app.use("/api/v1/publications", createPublishingRouter(publishingService, authService, config));
  app.use("/api/v1/schedules", createSchedulingRouter(schedulingService, authService));
  app.use("/api/v1/media", createMediaRouter(mediaService, authService));
  app.use(createOAuth21Router(oauth21Service, authService, config));

  // MCP Streamable HTTP endpoint
  const mcpRuntime = createMcpRuntime({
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
    logger,
    startedAtMs,
  });
  if (config.MCP_ENABLED) {
    const allowedHostnames = Array.from(new Set(config.MCP_ALLOWED_HOSTS.map(extractHostname)));
    const mcpMiddlewares = [
      hostHeaderValidation(allowedHostnames),
      originValidation(allowedHostnames),
    ];

    if (config.MCP_REQUIRE_AUTH) {
      mcpMiddlewares.push(
        requireBearerAuth({
          verifier: oauth21Service.tokenVerifier,
          expectedResource: new URL(config.effectiveMcpResourceUrl),
          resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(
            new URL(config.effectiveMcpResourceUrl),
          ),
        }),
      );
    }

    app.use("/mcp", ...mcpMiddlewares, (req, res, next) => {
      void mcpRuntime.handler(req, res, req.body).catch(next);
    });
  }

  if (config.NODE_ENV !== "test") {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const webDistDir = path.resolve(__dirname, "../../web/dist");
    const indexHtmlPath = path.join(webDistDir, "index.html");
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(webDistDir, { index: false }));
      app.use((req, res, next) => {
        if (
          (req.method !== "GET" && req.method !== "HEAD") ||
          req.path.startsWith("/api/") ||
          req.path.startsWith("/health/") ||
          req.path.startsWith("/oauth/") ||
          req.path.startsWith("/.well-known/") ||
          req.path.startsWith("/mcp")
        ) {
          next();
          return;
        }
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  return {
    app,
    mcpRuntime,
    authService,
    linkedInService,
    oauth21Service,
    draftService,
    previewService,
    approvalService,
    publishingService,
    schedulingService,
    mediaService,
    emailAdapter,
  };
}
