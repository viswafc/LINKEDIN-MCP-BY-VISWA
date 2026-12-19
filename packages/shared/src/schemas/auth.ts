import { z } from "zod";

export const RegisterRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(12, "Password must be at least 12 characters").max(128),
  displayName: z.string().trim().min(1).max(120),
});

export const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(128),
});

export const PasswordForgotRequestSchema = z.object({
  email: z.string().trim().email().max(320),
});

export const PasswordResetRequestSchema = z.object({
  token: z.string().trim().min(16).max(256),
  newPassword: z.string().min(12, "Password must be at least 12 characters").max(128),
});

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  emailVerified: z.boolean(),
  googleLinked: z.boolean().optional(),
  hasPassword: z.boolean().optional(),
  status: z.enum(["ACTIVE", "DISABLED"]),
  createdAt: z.string(),
});

export const AuthSessionResponseSchema = z.object({
  user: UserProfileSchema,
  csrfToken: z.string(),
});

export const LinkedAccountStatusSchema = z.enum([
  "CONNECTED",
  "EXPIRED",
  "REAUTHORIZATION_REQUIRED",
  "REVOKED",
  "DISCONNECTED",
  "ERROR",
]);

export const PublishingAuthorizationModeSchema = z.enum(["REVIEW", "DIRECT", "DRAFT_ONLY"]);

export const LinkedAccountSummarySchema = z.object({
  id: z.string().uuid(),
  provider: z.literal("linkedin"),
  providerSubject: z.string(),
  displayName: z.string().nullable(),
  email: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  grantedScopes: z.array(z.string()),
  status: LinkedAccountStatusSchema,
  publishingMode: PublishingAuthorizationModeSchema.default("REVIEW"),
  directPublishEnabledAt: z.string().nullable().default(null),
  tokenExpiresAt: z.string().nullable(),
  lastValidatedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const LinkedAccountPermissionsSchema = z.object({
  accountId: z.string().uuid(),
  status: LinkedAccountStatusSchema,
  grantedScopes: z.array(z.string()),
  capabilities: z.object({
    canResolveIdentity: z.boolean(),
    canPublishPersonalText: z.boolean(),
    canPublishOrganization: z.boolean(),
    canReadAnalytics: z.boolean(),
  }),
  tokenExpiresAt: z.string().nullable(),
  reauthorizationRequired: z.boolean(),
});

export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;
export type LoginRequest = z.infer<typeof LoginRequestSchema>;
export type UserProfile = z.infer<typeof UserProfileSchema>;
export type AuthSessionResponse = z.infer<typeof AuthSessionResponseSchema>;
export type LinkedAccountSummary = z.infer<typeof LinkedAccountSummarySchema>;
export type PublishingAuthorizationMode = z.infer<typeof PublishingAuthorizationModeSchema>;
export type LinkedAccountPermissions = z.infer<typeof LinkedAccountPermissionsSchema>;
