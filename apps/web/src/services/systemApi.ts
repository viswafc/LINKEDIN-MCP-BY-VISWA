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
