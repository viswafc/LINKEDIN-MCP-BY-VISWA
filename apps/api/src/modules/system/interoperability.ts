import { APP_NAME, APP_TAGLINE, APP_VERSION, LINKEDIN_POST_MAX_LENGTH } from "@linkedin-mcp/shared";
import type { AppConfig } from "../../config/env.js";

export interface ClientCompatibilityEntry {
  id: string;
  platform: string;
  surface: string;
  transport: "streamable-http" | "rest-openapi";
  authMethod: string;
  localSupported: boolean;
  remoteHttpsRequired: boolean;
  accountTierNote: string;
  verificationStatus: "VERIFIED_LOCAL_PROTOCOL" | "DOCUMENTED_PENDING_PUBLIC_DEPLOY";
  knownRestrictions: string[];
  configExample: Record<string, unknown>;
}

export function buildInteroperabilityCatalog(config: AppConfig): {
  mcpEndpoint: string;
  oauthIssuer: string;
  protectedResourceMetadata: string;
  authorizationServerMetadata: string;
  jwksUri: string;
  revocationEndpoint: string;
  signingAlgorithms: string[];
  openApiSpecUrl: string;
  platforms: ClientCompatibilityEntry[];
} {
  const issuer = config.effectiveIssuerUrl.replace(/\/$/, "");
  const mcpEndpoint = config.effectiveMcpResourceUrl;
  const openApiSpecUrl = `${config.APP_BASE_URL.replace(/\/$/, "")}/api/v1/openapi.json`;

  return {
    mcpEndpoint,
    oauthIssuer: issuer,
    protectedResourceMetadata: `${issuer}/.well-known/oauth-protected-resource/mcp`,
    authorizationServerMetadata: `${issuer}/.well-known/oauth-authorization-server`,
    jwksUri: `${issuer}/.well-known/jwks.json`,
    revocationEndpoint: `${issuer}/oauth/revoke`,
    signingAlgorithms: [config.OAUTH_SIGNING_ALG],
    openApiSpecUrl,
    platforms: [
      {
        id: "cursor",
        platform: "Cursor",
        surface: "Desktop IDE (.cursor/mcp.json)",
        transport: "streamable-http",
        authMethod: "OAuth 2.1 + PKCE S256 (or Bearer token env ref)",
        localSupported: true,
        remoteHttpsRequired: false,
        accountTierNote: "Works on local developer workstations without public HTTPS.",
        verificationStatus: "VERIFIED_LOCAL_PROTOCOL",
        knownRestrictions: [
          "Uses top-level 'mcpServers' key in .cursor/mcp.json.",
          "Requires LINKEDIN_LIVE_PUBLISH_ENABLED=true outside test mode before live LinkedIn posts.",
        ],
        configExample: {
          mcpServers: {
            "linkedin-mcp-by-viswa": {
              url: mcpEndpoint,
              headers: {
                Authorization: "Bearer ${env:LINKEDIN_MCP_ACCESS_TOKEN}",
              },
            },
          },
        },
      },
      {
        id: "vscode",
        platform: "VS Code",
        surface: "GitHub Copilot MCP (.vscode/mcp.json)",
        transport: "streamable-http",
        authMethod: "OAuth 2.1 + PKCE S256 (RFC 9728 discovery)",
        localSupported: true,
        remoteHttpsRequired: false,
        accountTierNote: "Works locally via .vscode/mcp.json with Copilot Chat agent mode.",
        verificationStatus: "VERIFIED_LOCAL_PROTOCOL",
        knownRestrictions: ["Uses top-level 'servers' key and requires explicit 'type': 'http'."],
        configExample: {
          servers: {
            "linkedin-mcp-by-viswa": {
              type: "http",
              url: mcpEndpoint,
            },
          },
        },
      },
      {
        id: "gemini-cli",
        platform: "Google Gemini",
        surface: "Gemini CLI (~/.gemini/settings.json)",
        transport: "streamable-http",
        authMethod: "OAuth 2.0/2.1 automatic discovery",
        localSupported: true,
        remoteHttpsRequired: false,
        accountTierNote: "Supports localhost Streamable HTTP in terminal developer workflows.",
        verificationStatus: "VERIFIED_LOCAL_PROTOCOL",
        knownRestrictions: [
          "Local CLI compatibility does not imply Gemini consumer web app compatibility.",
        ],
        configExample: {
          mcpServers: {
            "linkedin-mcp-by-viswa": {
              httpUrl: mcpEndpoint,
              authProviderType: "oauth",
            },
          },
        },
      },
      {
        id: "gemini-consumer",
        platform: "Google Gemini",
        surface: "Gemini Consumer App (Connected Apps)",
        transport: "streamable-http",
        authMethod: "Remote OAuth 2.1 over public HTTPS",
        localSupported: false,
        remoteHttpsRequired: true,
        accountTierNote:
          "Available to eligible personal Google accounts; Workspace/Enterprise accounts require IT governance.",
        verificationStatus: "DOCUMENTED_PENDING_PUBLIC_DEPLOY",
        knownRestrictions: [
          "Requires internet-reachable HTTPS MCP and Authorization Server endpoints.",
          "Cannot connect directly to 127.0.0.1/localhost without public HTTPS hosting.",
        ],
        configExample: {
          mcpServerUrl: "https://your-public-domain.example.com/mcp",
          transport: "streamable-http",
        },
      },
      {
        id: "gemini-api-openapi",
        platform: "Google Gemini / Custom Agents",
        surface: "Gemini API & Google AI Studio SDK",
        transport: "rest-openapi",
        authMethod: "Session Cookie + CSRF or REST Function-Calling Adapter",
        localSupported: true,
        remoteHttpsRequired: false,
        accountTierNote: "Developer API / SDK surface; separate from consumer Gemini chat.",
        verificationStatus: "VERIFIED_LOCAL_PROTOCOL",
        knownRestrictions: [
          "Requires custom function-calling adapter consuming /api/v1/openapi.json when MCP transport is not used.",
        ],
        configExample: {
          openApiSpecUrl,
          baseUrl: config.APP_BASE_URL,
        },
      },
      {
        id: "claude",
        platform: "Claude",
        surface: "Claude.ai Remote Custom Connectors / Claude Desktop / Claude Code",
        transport: "streamable-http",
        authMethod: "OAuth 2.1 + PKCE S256 + RFC 9728/8414 + DCR (RFC 7591)",
        localSupported: true,
        remoteHttpsRequired: true,
        accountTierNote:
          "Claude Code supports localhost HTTP/OAuth; Claude.ai web custom connectors require public HTTPS.",
        verificationStatus: "DOCUMENTED_PENDING_PUBLIC_DEPLOY",
        knownRestrictions: [
          "Public multi-tenant remote exposure requires AS migration to oidc-provider/external IdP and browser consent UI.",
        ],
        configExample: {
          mcpServers: {
            "linkedin-mcp-by-viswa": {
              type: "http",
              url: mcpEndpoint,
            },
          },
        },
      },
      {
        id: "chatgpt",
        platform: "ChatGPT",
        surface: "Apps SDK / Developer Mode Remote MCP Connectors",
        transport: "streamable-http",
        authMethod: "OAuth 2.1 + PKCE S256 + RFC 8707 Resource Indicator + DCR/CIMD",
        localSupported: false,
        remoteHttpsRequired: true,
        accountTierNote:
          "Requires Developer Mode / paid workspace plans for private custom connectors and directory review for public apps.",
        verificationStatus: "DOCUMENTED_PENDING_PUBLIC_DEPLOY",
        knownRestrictions: [
          "Localhost URLs are rejected unless exposed over public HTTPS.",
          "Write tools trigger user approval prompts and require OAuth 2.1.",
        ],
        configExample: {
          connectorUrl: "https://your-public-domain.example.com/mcp",
          oauthDiscovery:
            "https://your-public-domain.example.com/.well-known/oauth-protected-resource/mcp",
        },
      },
    ],
  };
}

export function buildOpenApiDocument(config: AppConfig): Record<string, unknown> {
  const serverUrl = config.APP_BASE_URL.replace(/\/$/, "");
  return {
    openapi: "3.1.0",
    info: {
      title: APP_NAME,
      version: APP_VERSION,
      summary: APP_TAGLINE,
      description:
        "AI-independent REST/OpenAPI fallback specification for authorized LinkedIn drafts, previews, human approvals, and idempotent publications.",
    },
    servers: [{ url: serverUrl }],
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "linkedin_mcp_session",
        },
      },
    },
    paths: {
      "/health/live": {
        get: { summary: "Process liveness check", responses: { "200": { description: "OK" } } },
      },
      "/health/ready": {
        get: {
          summary: "PostgreSQL readiness check",
          responses: { "200": { description: "Ready" }, "503": { description: "Unavailable" } },
        },
      },
      "/api/v1/system/info": {
        get: {
          summary: "Non-sensitive application capabilities",
          responses: { "200": { description: "System info" } },
        },
      },
      "/api/v1/system/integrations": {
        get: {
          summary: "AI platform compatibility matrix & client config templates",
          responses: { "200": { description: "Integrations catalog" } },
        },
      },
      "/api/v1/drafts": {
        get: {
          summary: "List owned LinkedIn post drafts",
          responses: { "200": { description: "Draft list" } },
        },
        post: {
          summary: `Create unpublished post draft (max ${LINKEDIN_POST_MAX_LENGTH} chars)`,
          responses: { "201": { description: "Draft created" } },
        },
      },
      "/api/v1/drafts/{draftId}/preview": {
        post: {
          summary: "Generate exact unpublished preview & scope validation",
          responses: { "200": { description: "Exact preview" } },
        },
      },
      "/api/v1/drafts/{draftId}/approvals": {
        post: {
          summary:
            "Human-authenticated explicit publication approval (cookie session + CSRF required)",
          responses: { "201": { description: "Approval issued" } },
        },
      },
      "/api/v1/publications": {
        get: {
          summary: "List owned publication history",
          responses: { "200": { description: "Publications" } },
        },
        post: {
          summary: "Idempotent publication execution using single-use human approvalId",
          responses: {
            "201": { description: "Published" },
            "200": { description: "Failed or OUTCOME_UNKNOWN" },
          },
        },
      },
      "/api/v1/schedules": {
        post: {
          summary: "Schedule publication bound to human scheduling approval",
          responses: { "201": { description: "Scheduled" } },
        },
      },
      "/api/v1/schedules/calendar": {
        get: {
          summary: "List upcoming & historical scheduled publications",
          responses: { "200": { description: "Calendar items" } },
        },
      },
      "/api/v1/media/initialize": {
        post: {
          summary: "Initialize LinkedIn media upload session (mocked outside live mode)",
          responses: { "201": { description: "Media initialized" } },
        },
      },
    },
  };
}

export function generateClientConfig(
  config: AppConfig,
  clientId: string,
  baseUrlOverride?: string,
): {
  clientId: string;
  platform: string;
  targetFile: string;
  remoteHttpsRequired: boolean;
  troubleshooting: string[];
  configSnippet: Record<string, unknown>;
} {
  const catalog = buildInteroperabilityCatalog(config);
  const entry = catalog.platforms.find((p) => p.id === clientId);
  if (!entry) {
    throw new Error(`Unsupported integration client identifier: ${clientId}`);
  }
  const effectiveBase = (baseUrlOverride ?? config.APP_BASE_URL).replace(/\/$/, "");
  const effectiveMcp = `${effectiveBase}/mcp`;

  const snippet = JSON.parse(
    JSON.stringify(entry.configExample).replaceAll(catalog.mcpEndpoint, effectiveMcp),
  ) as Record<string, unknown>;

  const targetFiles: Record<string, string> = {
    cursor: ".cursor/mcp.json",
    vscode: ".vscode/mcp.json",
    "gemini-cli": "~/.gemini/settings.json",
    claude: "Claude Web/Desktop -> Settings -> Connectors -> Add custom connector",
    chatgpt: "ChatGPT Developer Mode -> Apps/Connectors (HTTPS required)",
    "generic-mcp": "Any Streamable HTTP MCP Client (RFC 9728 / OAuth 2.1)",
  };

  return {
    clientId: entry.id,
    platform: entry.platform,
    targetFile: targetFiles[entry.id] ?? entry.surface,
    remoteHttpsRequired: entry.remoteHttpsRequired,
    troubleshooting: [
      `Verify GET ${effectiveBase}/health/ready returns HTTP 200 before connecting.`,
      `Verify ${effectiveBase}/.well-known/oauth-protected-resource/mcp is reachable from the client.`,
      ...entry.knownRestrictions,
    ],
    configSnippet: snippet,
  };
}
