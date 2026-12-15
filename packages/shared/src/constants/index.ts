export const APP_NAME = "LINKEDIN MCP BY VISWA";
export const APP_TAGLINE = "Connect once. Manage through any compatible AI.";
export const APP_VERSION = "0.1.0";
export const CURRENT_PHASE = "Phase 1 — Project Foundation and Core Infrastructure";
export const REPOSITORY_URL = "https://github.com/viswafc/LINKEDIN-MCP-BY-VISWA";

export const INFRASTRUCTURE_CAPABILITIES = [
  "rest-health-liveness",
  "rest-health-readiness",
  "rest-system-info",
  "mcp-local-streamable-http",
  "mcp-read-only-system-tools",
] as const;

export const PLANNED_CAPABILITIES = [
  { name: "User Authentication & Sessions", phase: "Phase 2", status: "planned" },
  { name: "LinkedIn OAuth 2.0 / OIDC Connection", phase: "Phase 2", status: "planned" },
  { name: "Drafts, Previews & Human Approval Gate", phase: "Phase 3", status: "planned" },
  { name: "Verified LinkedIn Text Publishing", phase: "Phase 3", status: "planned" },
  { name: "Authenticated Remote MCP (OAuth 2.1)", phase: "Phase 4", status: "planned" },
  { name: "Persistent Scheduling & Media Uploads", phase: "Phase 6", status: "planned" },
] as const;

export const SUPPORTED_CLIENT_TARGETS = [
  { name: "Claude", mode: "Remote MCP Custom Connector", status: "Phase 5 target" },
  { name: "ChatGPT", mode: "Apps SDK / Developer Mode MCP", status: "Phase 5 target" },
  { name: "Cursor & VS Code", mode: "Remote MCP (Streamable HTTP)", status: "Phase 5 target" },
  { name: "Gemini CLI & Custom Agents", mode: "MCP or REST/OpenAPI", status: "Phase 5 target" },
] as const;
