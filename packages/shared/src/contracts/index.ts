import type { z } from "zod";
import type {
  HealthLiveResponseSchema,
  HealthReadyResponseSchema,
  LinkedInIntegrationStatusSchema,
  ServiceStatusToolOutputSchema,
  SystemInfoResponseSchema,
  DatabaseCheckStatusSchema,
} from "../schemas/index.js";

export type DatabaseCheckStatus = z.infer<typeof DatabaseCheckStatusSchema>;
export type HealthLiveResponse = z.infer<typeof HealthLiveResponseSchema>;
export type HealthReadyResponse = z.infer<typeof HealthReadyResponseSchema>;
export type LinkedInIntegrationStatus = z.infer<typeof LinkedInIntegrationStatusSchema>;
export type SystemInfoResponse = z.infer<typeof SystemInfoResponseSchema>;
export type ServiceStatusToolOutput = z.infer<typeof ServiceStatusToolOutputSchema>;
