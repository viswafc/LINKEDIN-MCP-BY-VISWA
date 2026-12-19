export const APP_NAME = "LINKEDIN MCP BY VISWA";
export const APP_TAGLINE = "Your LinkedIn. Your AI. Your control.";
export const APP_VERSION = "1.0.0";
export const CURRENT_PHASE = "v1.0.0 — Production Release";
export const MCP_TOOL_COUNT = 28;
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
  "direct-publishing-policy",
  "idempotent-publishing-engine",
  "mcp-universal-tool-suite",
  "persistent-scheduling",
  "media-upload-pipeline",
  "native-chat-image-ingestion",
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
  {
    name: "Conversational LinkedIn Publishing (Text & Images)",
    phase: "Live",
    status: "live_verified",
  },
  { name: "Native Chat Image Ingestion & WebP Conversion", phase: "Live", status: "live_verified" },
  { name: "Review, Direct & Draft-Only Authorization Modes", phase: "Live", status: "implemented" },
  { name: "Persistent Scheduling & Publication History", phase: "Live", status: "implemented" },
] as const;

export const SUPPORTED_CLIENT_TARGETS = [
  {
    name: "ChatGPT",
    mode: "Custom MCP Connector (OAuth 2.1 + PKCE + CIMD)",
    status: "Live verified",
  },
  {
    name: "Claude",
    mode: "Custom Connector / Claude Code (Streamable HTTP)",
    status: "OAuth 2.1 compatible",
  },
  {
    name: "Cursor & VS Code",
    mode: "Remote MCP (Streamable HTTP)",
    status: "OAuth 2.1 compatible",
  },
  { name: "Gemini CLI & Agents", mode: "Streamable HTTP MCP / REST OpenAPI", status: "Supported" },
] as const;
