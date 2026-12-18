import type { ActorType, AuditOutcome, Prisma, PrismaClient } from "@prisma/client";

export type AuditEventType =
  | "USER_REGISTERED"
  | "LOGIN_SUCCEEDED"
  | "LOGIN_FAILED"
  | "SESSION_REVOKED"
  | "PASSWORD_RESET_REQUESTED"
  | "PASSWORD_RESET_COMPLETED"
  | "EMAIL_VERIFICATION_COMPLETED"
  | "LINKEDIN_CONNECTION_STARTED"
  | "LINKEDIN_CONNECTION_SUCCEEDED"
  | "LINKEDIN_CONNECTION_FAILED"
  | "LINKEDIN_REAUTHORIZATION_REQUIRED"
  | "LINKEDIN_ACCOUNT_DISCONNECTED"
  | "AI_CLIENT_AUTHORIZED"
  | "AI_CLIENT_ACCESS_REVOKED"
  | "OAUTH_SIGNING_KEY_ROTATED"
  | "AUTHORIZATION_DENIED"
  | "CREDENTIAL_DECRYPTION_FAILED"
  | "DRAFT_CREATED"
  | "DRAFT_UPDATED"
  | "DRAFT_ARCHIVED"
  | "DRAFT_DELETED"
  | "PREVIEW_GENERATED"
  | "PUBLICATION_APPROVED"
  | "PUBLICATION_APPROVAL_REVOKED"
  | "PUBLICATION_APPROVAL_EXPIRED"
  | "PUBLICATION_STARTED"
  | "PUBLICATION_SUCCEEDED"
  | "PUBLICATION_FAILED"
  | "PUBLICATION_OUTCOME_UNKNOWN"
  | "DUPLICATE_PUBLICATION_PREVENTED"
  | "PUBLICATION_APPROVAL_REQUESTED"
  | "MCP_TOOL_DENIED"
  | "SCHEDULE_CREATED"
  | "SCHEDULE_RESCHEDULED"
  | "SCHEDULE_CANCELLED"
  | "SCHEDULE_EXECUTED"
  | "MEDIA_INITIALIZED"
  | "MEDIA_COMPLETED"
  | "PUBLISHING_POLICY_UPDATED"
  | "DIRECT_PUBLISH_AUTHORIZED";

export interface AuditService {
  record(input: {
    userId?: string | null;
    eventType: AuditEventType;
    actorType: ActorType;
    targetResourceType?: string;
    targetResourceId?: string;
    correlationId?: string;
    outcome: AuditOutcome;
    metadata?: Prisma.InputJsonValue;
  }): Promise<void>;
}

export function createAuditService(prisma: PrismaClient | null): AuditService {
  return {
    async record(input): Promise<void> {
      if (!prisma) return;
      await prisma.auditLog.create({
        data: {
          userId: input.userId ?? null,
          eventType: input.eventType,
          actorType: input.actorType,
          targetResourceType: input.targetResourceType ?? null,
          targetResourceId: input.targetResourceId ?? null,
          correlationId: input.correlationId ?? null,
          outcome: input.outcome,
          ...(input.metadata !== undefined ? { metadata: input.metadata } : {}),
        },
      });
    },
  };
}
