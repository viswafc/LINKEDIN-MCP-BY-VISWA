export const APP_NAME = "LINKEDIN MCP BY VISWA";
export const APP_TAGLINE = "Connect once. Manage through any compatible AI.";
export const APP_VERSION = "0.8.0";
export const CURRENT_PHASE = "Phase 8 — Public Distribution Preparation";
export const REPOSITORY_URL = "https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA";
export const LINKEDIN_POST_MAX_LENGTH = 3000;

export const INFRASTRUCTURE_CAPABILITIES = [
  "rest-health-liveness",
  "rest-health-readiness",
  "rest-system-info",
  "user-auth-sessions",
  "encrypted-credential-vault",
  "linkedin-oauth-oidc",
  "oauth21-ai-client-foundation",
  "mcp-streamable-http",
  "draft-versioning",
  "human-approval-gateway",
  "idempotent-publishing-engine",
  "mcp-universal-tool-suite",
  "persistent-scheduling",
  "media-upload-pipeline",
  "operational-metrics",
  "webhook-email-adapter",
] as const;

export const AI_CLIENT_SCOPES = [
  "account:read",
  "account:manage",
  "draft:read",
  "draft:write",
  "publish:request",
  "publish:execute",
  "schedule:manage",
] as const;

export const PLANNED_CAPABILITIES = [
  { name: "Drafts, Previews & Human Approval Gate", phase: "Phase 3", status: "implemented" },
  { name: "Verified LinkedIn Text Publishing", phase: "Phase 3", status: "awaiting_live_check" },
  { name: "Full Authenticated MCP Tool Suite", phase: "Phase 4", status: "implemented" },
  { name: "Persistent Scheduling & Media Uploads", phase: "Phase 6", status: "implemented_mocked" },
] as const;

export const SUPPORTED_CLIENT_TARGETS = [
  { name: "Claude", mode: "Remote MCP Custom Connector", status: "Phase 5 target" },
  { name: "ChatGPT", mode: "Apps SDK / Developer Mode MCP", status: "Phase 5 target" },
  { name: "Cursor & VS Code", mode: "Remote MCP (Streamable HTTP)", status: "Phase 5 target" },
  { name: "Gemini CLI & Custom Agents", mode: "MCP or REST/OpenAPI", status: "Phase 5 target" },
] as const;
