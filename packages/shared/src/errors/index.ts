import { z } from "zod";

export const ErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "DATABASE_UNAVAILABLE",
  "CAPABILITY_UNAVAILABLE",
  "CONFIGURATION_UNAVAILABLE",
  "FORBIDDEN_ORIGIN",
  "INVALID_STATE",
  "TOKEN_EXPIRED",
  "INSUFFICIENT_SCOPE",
  "PROVIDER_ERROR",
  "INTERNAL_ERROR",
]);

export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string(),
    correlationId: z.string().optional(),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof ApiErrorSchema>;
