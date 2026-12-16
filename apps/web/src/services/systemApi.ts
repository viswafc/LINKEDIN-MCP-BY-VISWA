import {
  HealthReadyResponseSchema,
  SystemInfoResponseSchema,
  type HealthReadyResponse,
  type SystemInfoResponse,
} from "@linkedin-mcp/shared";

export interface BackendConnectivityState {
  systemInfo: SystemInfoResponse;
  readiness: HealthReadyResponse;
}

export async function fetchBackendStatus(signal?: AbortSignal): Promise<BackendConnectivityState> {
  const [infoRes, readyRes] = await Promise.all([
    fetch("/api/v1/system/info", signal ? { signal } : undefined),
    fetch("/health/ready", signal ? { signal } : undefined),
  ]);

  if (!infoRes.ok) {
    throw new Error(`System info request failed with HTTP ${infoRes.status}`);
  }

  const infoJson: unknown = await infoRes.json();
  const readyJson: unknown = await readyRes.json();

  const systemInfo = SystemInfoResponseSchema.parse(infoJson);
  const readiness = HealthReadyResponseSchema.parse(readyJson);

  return { systemInfo, readiness };
}

export interface IntegrationPlatformItem {
  id: string;
  platform: string;
  surface: string;
  transport: string;
  authMethod: string;
  localSupported: boolean;
  remoteHttpsRequired: boolean;
  accountTierNote: string;
  verificationStatus: string;
  knownRestrictions: string[];
  configExample: Record<string, unknown>;
}

export interface IntegrationsCatalog {
  mcpEndpoint: string;
  oauthIssuer: string;
  protectedResourceMetadata: string;
  authorizationServerMetadata: string;
  openApiSpecUrl: string;
  platforms: IntegrationPlatformItem[];
}

export interface GeneratedClientConfig {
  clientId: string;
  platform: string;
  targetFile: string;
  remoteHttpsRequired: boolean;
  troubleshooting: string[];
  configSnippet: Record<string, unknown>;
}

export async function fetchIntegrationsCatalog(signal?: AbortSignal): Promise<IntegrationsCatalog> {
  const res = await fetch("/api/v1/system/integrations", signal ? { signal } : undefined);
  if (!res.ok) throw new Error(`Failed to fetch integrations catalog (HTTP ${res.status})`);
  return (await res.json()) as IntegrationsCatalog;
}

export async function fetchGeneratedClientConfig(
  client: string,
  baseUrl?: string,
): Promise<GeneratedClientConfig> {
  const params = new URLSearchParams({ client });
  if (baseUrl?.trim()) params.set("baseUrl", baseUrl.trim());
  const res = await fetch(`/api/v1/system/integrations/config?${params.toString()}`);
  if (!res.ok) throw new Error(`Failed to generate client config (HTTP ${res.status})`);
  return (await res.json()) as GeneratedClientConfig;
}
