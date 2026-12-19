import { createHash } from "node:crypto";
import type { PrismaClient, User } from "@prisma/client";
import type { UserProfile } from "@linkedin-mcp/shared";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from "../../security/cryptoTokens.js";
import type { AuditService } from "../audit/audit.service.js";
import type { EmailDeliveryAdapter } from "./emailAdapter.js";
import type { GoogleOidcProvider } from "./googleOidcProvider.js";

export interface SessionContext {
  sessionId: string;
  userId: string;
  user: UserProfile;
  csrfTokenHash: string;
}

export interface IssuedSession {
  user: UserProfile;
  rawSessionToken: string;
  rawCsrfToken: string;
  sessionId: string;
  absoluteExpiresAt: Date;
}

function toUserProfile(user: User): UserProfile {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    emailVerified: user.emailVerifiedAt !== null,
    googleLinked: user.googleSubject !== null,
    hasPassword: user.passwordHash !== null,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
  };
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function createAuthService(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  audit: AuditService;
  emailAdapter: EmailDeliveryAdapter;
  googleProvider?: GoogleOidcProvider;
}) {
  const { prisma, config, audit, emailAdapter, googleProvider } = deps;

  function requireDb(): PrismaClient {
    if (!prisma) {
      throw new AppError({
        statusCode: 503,
        code: "DATABASE_UNAVAILABLE",
        message: "Database is not configured",
      });
    }
    return prisma;
  }

  async function issueSession(params: {
    db: PrismaClient;
    user: User;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<IssuedSession> {
    const rawSessionToken = generateOpaqueToken(32);
    const rawCsrfToken = generateOpaqueToken(24);
    const now = Date.now();
    const idleExpiresAt = new Date(now + config.SESSION_IDLE_TIMEOUT_MS);
    const absoluteExpiresAt = new Date(now + config.SESSION_ABSOLUTE_TIMEOUT_MS);

    const session = await params.db.userSession.create({
      data: {
        userId: params.user.id,
        tokenHash: hashOpaqueToken(rawSessionToken),
        csrfTokenHash: hashOpaqueToken(rawCsrfToken),
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
        userAgent: params.userAgent?.slice(0, 512) ?? null,
        lastActivityAt: new Date(now),
        idleExpiresAt,
        absoluteExpiresAt,
      },
    });

    return {
      user: toUserProfile(params.user),
      rawSessionToken,
      rawCsrfToken,
      sessionId: session.id,
      absoluteExpiresAt,
    };
  }

  return {
    async register(input: {
      email: string;
      password: string;
      displayName: string;
      correlationId?: string;
      ipAddress?: string;
      userAgent?: string;
    }): Promise<IssuedSession> {
      const db = requireDb();
      const email = normalizeEmail(input.email);

      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: "An account with this email already exists",
        });
      }

      const passwordHash = await hashPassword(input.password);
      const rawVerifyToken = generateOpaqueToken(32);

      const user = await db.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            passwordHash,
            displayName: input.displayName.trim(),
            emailVerifiedAt: null,
          },
        });

        await tx.emailVerificationToken.create({
          data: {
            userId: created.id,
            tokenHash: hashOpaqueToken(rawVerifyToken),
            expiresAt: new Date(Date.now() + 24 * 3_600_000),
          },
        });

        return created;
      });

      let emailDeliveryFailed = false;
      if (emailAdapter.enabled) {
        try {
          await emailAdapter.sendVerification(user.email, rawVerifyToken);
        } catch {
          // Account creation already succeeded; keep user unverified instead of failing registration with HTTP 500.
          emailDeliveryFailed = true;
        }
      }

      await audit.record({
        userId: user.id,
        eventType: "USER_REGISTERED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: user.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: {
          emailDeliveryEnabled: emailAdapter.enabled,
          emailDeliveryFailed,
        },
      });

      return issueSession({
        db,
        user,
        ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      });
    },

    async login(input: {
      email: string;
      password: string;
      priorSessionToken?: string;
      correlationId?: string;
      ipAddress?: string;
      userAgent?: string;
    }): Promise<IssuedSession> {
      const db = requireDb();
      const email = normalizeEmail(input.email);
      const user = await db.user.findUnique({ where: { email } });

      if (!user) {
        await audit.record({
          eventType: "LOGIN_FAILED",
          actorType: "USER",
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "FAILURE",
          metadata: { reason: "invalid_credentials" },
        });
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      if (user.status !== "ACTIVE") {
        await audit.record({
          userId: user.id,
          eventType: "LOGIN_FAILED",
          actorType: "USER",
          targetResourceType: "user",
          targetResourceId: user.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "DENIED",
          metadata: { reason: "account_disabled" },
        });
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Account is disabled",
        });
      }

      const valid = user.passwordHash
        ? await verifyPassword(user.passwordHash, input.password)
        : false;
      if (!valid) {
        await audit.record({
          userId: user.id,
          eventType: "LOGIN_FAILED",
          actorType: "USER",
          targetResourceType: "user",
          targetResourceId: user.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "FAILURE",
          metadata: { reason: "invalid_credentials" },
        });
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      // Rotate any prior session token to prevent session fixation.
      if (input.priorSessionToken) {
        await db.userSession.updateMany({
          where: { tokenHash: hashOpaqueToken(input.priorSessionToken), revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      const issued = await issueSession({
        db,
        user,
        ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      });

      await audit.record({
        userId: user.id,
        eventType: "LOGIN_SUCCEEDED",
        actorType: "USER",
        targetResourceType: "user_session",
        targetResourceId: issued.sessionId,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
      });

      return issued;
    },

    async authenticateSession(rawSessionToken: string): Promise<SessionContext | null> {
      const db = requireDb();
      const tokenHash = hashOpaqueToken(rawSessionToken);
      const session = await db.userSession.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!session || session.revokedAt !== null) {
        return null;
      }

      const now = new Date();
      if (session.idleExpiresAt <= now || session.absoluteExpiresAt <= now) {
        await db.userSession.update({
          where: { id: session.id },
          data: { revokedAt: now },
        });
        return null;
      }

      if (session.user.status !== "ACTIVE") {
        return null;
      }

      // Slide idle expiration forward up to absoluteExpiresAt.
      const nextIdle = new Date(
        Math.min(
          now.getTime() + config.SESSION_IDLE_TIMEOUT_MS,
          session.absoluteExpiresAt.getTime(),
        ),
      );
      await db.userSession.update({
        where: { id: session.id },
        data: { lastActivityAt: now, idleExpiresAt: nextIdle },
      });

      return {
        sessionId: session.id,
        userId: session.userId,
        user: toUserProfile(session.user),
        csrfTokenHash: session.csrfTokenHash,
      };
    },

    async refreshSessionCsrf(sessionId: string): Promise<string> {
      const db = requireDb();
      const rawCsrfToken = generateOpaqueToken(24);
      await db.userSession.update({
        where: { id: sessionId },
        data: { csrfTokenHash: hashOpaqueToken(rawCsrfToken) },
      });
      return rawCsrfToken;
    },

    async logout(sessionId: string, userId: string, correlationId?: string): Promise<void> {
      const db = requireDb();
      await db.userSession.updateMany({
        where: { id: sessionId, userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await audit.record({
        userId,
        eventType: "SESSION_REVOKED",
        actorType: "USER",
        targetResourceType: "user_session",
        targetResourceId: sessionId,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });
    },

    async logoutAll(userId: string, correlationId?: string): Promise<void> {
      const db = requireDb();
      await db.userSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await audit.record({
        userId,
        eventType: "SESSION_REVOKED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: userId,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { scope: "all_sessions" },
      });
    },

    async verifyEmail(rawToken: string, correlationId?: string): Promise<void> {
      const db = requireDb();
      const tokenHash = hashOpaqueToken(rawToken);
      const record = await db.emailVerificationToken.findUnique({ where: { tokenHash } });
      if (!record || record.consumedAt !== null || record.expiresAt <= new Date()) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "Verification token is invalid or expired",
        });
      }

      const now = new Date();
      await db.$transaction(async (tx) => {
        const consumed = await tx.emailVerificationToken.updateMany({
          where: { id: record.id, consumedAt: null },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new AppError({
            statusCode: 400,
            code: "INVALID_STATE",
            message: "Verification token is invalid or expired",
          });
        }
        await tx.user.update({
          where: { id: record.userId },
          data: { emailVerifiedAt: now },
        });
      });

      await audit.record({
        userId: record.userId,
        eventType: "EMAIL_VERIFICATION_COMPLETED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: record.userId,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });
    },

    async requestPasswordReset(emailInput: string, correlationId?: string): Promise<void> {
      if (!emailAdapter.enabled) {
        throw new AppError({
          statusCode: 503,
          code: "CONFIGURATION_UNAVAILABLE",
          message: "Email delivery is not configured for password recovery",
        });
      }
      const db = requireDb();
      const email = normalizeEmail(emailInput);
      const user = await db.user.findUnique({ where: { email } });
      if (!user || user.status !== "ACTIVE") {
        // Generic non-enumerating completion.
        return;
      }

      const rawToken = generateOpaqueToken(32);
      await db.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: hashOpaqueToken(rawToken),
          expiresAt: new Date(Date.now() + 30 * 60_000),
        },
      });

      await emailAdapter.sendPasswordReset(user.email, rawToken);
      await audit.record({
        userId: user.id,
        eventType: "PASSWORD_RESET_REQUESTED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: user.id,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });
    },

    async resetPassword(
      rawToken: string,
      newPassword: string,
      correlationId?: string,
    ): Promise<void> {
      const db = requireDb();
      const tokenHash = hashOpaqueToken(rawToken);
      const record = await db.passwordResetToken.findUnique({ where: { tokenHash } });
      if (!record || record.consumedAt !== null || record.expiresAt <= new Date()) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "Password reset token is invalid or expired",
        });
      }

      const newHash = await hashPassword(newPassword);
      const now = new Date();

      await db.$transaction(async (tx) => {
        const consumed = await tx.passwordResetToken.updateMany({
          where: { id: record.id, consumedAt: null },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new AppError({
            statusCode: 400,
            code: "INVALID_STATE",
            message: "Password reset token is invalid or expired",
          });
        }
        await tx.user.update({
          where: { id: record.userId },
          data: { passwordHash: newHash },
        });
        await tx.userSession.updateMany({
          where: { userId: record.userId, revokedAt: null },
          data: { revokedAt: now },
        });
      });

      await audit.record({
        userId: record.userId,
        eventType: "PASSWORD_RESET_COMPLETED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: record.userId,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });
    },

    async deleteAccount(userId: string, password: string, correlationId?: string): Promise<void> {
      const db = requireDb();
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "User not found" });
      }
      const valid = user.passwordHash
        ? await verifyPassword(user.passwordHash, password)
        : password === "DELETE";
      if (!valid) {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: user.passwordHash
            ? "Password confirmation failed"
            : "Type DELETE to confirm Google-authenticated account deletion",
        });
      }

      await db.$transaction(async (tx) => {
        await tx.scheduledPublication.deleteMany({ where: { ownerUserId: userId } });
        await tx.publicationAttempt.deleteMany({
          where: { publication: { ownerUserId: userId } },
        });
        await tx.publication.deleteMany({ where: { ownerUserId: userId } });
        await tx.idempotencyRecord.deleteMany({ where: { ownerUserId: userId } });
        await tx.publicationApproval.deleteMany({ where: { ownerUserId: userId } });
        await tx.postDraft.updateMany({
          where: { ownerUserId: userId },
          data: { currentVersionId: null },
        });
        await tx.postDraftVersion.deleteMany({ where: { draft: { ownerUserId: userId } } });
        await tx.postDraft.deleteMany({ where: { ownerUserId: userId } });
        await tx.mediaAsset.deleteMany({ where: { ownerUserId: userId } });
        await tx.linkedAccount.deleteMany({ where: { userId } });
        await tx.user.delete({ where: { id: userId } });
      });

      await audit.record({
        eventType: "SESSION_REVOKED",
        actorType: "USER",
        targetResourceType: "user",
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { action: "account_deleted" },
      });
    },

    async initiateGoogleAuth(input: {
      mode: "SIGNIN" | "LINK";
      userId?: string;
      correlationId?: string;
    }): Promise<{ authorizationUrl: string }> {
      const db = requireDb();
      if (!googleProvider?.isConfigured) {
        throw new AppError({
          statusCode: 503,
          code: "CONFIGURATION_UNAVAILABLE",
          message: "Google Sign-In is not configured on this server.",
        });
      }
      if (input.mode === "LINK" && !input.userId) {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Authentication is required to link a Google account.",
        });
      }

      const state = generateOpaqueToken(32);
      const nonce = generateOpaqueToken(24);
      const codeVerifier = generateOpaqueToken(48);
      const codeChallenge = createHash("sha256").update(codeVerifier, "ascii").digest("base64url");

      await db.googleOAuthTransaction.create({
        data: {
          stateHash: hashOpaqueToken(state),
          nonce,
          codeVerifier,
          mode: input.mode,
          userId: input.mode === "LINK" ? (input.userId ?? null) : null,
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      });

      const authorizationUrl = googleProvider.buildAuthorizationUrl({
        state,
        nonce,
        codeChallenge,
      });

      await audit.record({
        ...(input.userId ? { userId: input.userId } : {}),
        eventType: "LOGIN_SUCCEEDED",
        actorType: "USER",
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { provider: "google", action: "initiated", mode: input.mode },
      });

      return { authorizationUrl };
    },

    async handleGoogleCallback(input: {
      code: string;
      state: string;
      priorSessionToken?: string;
      correlationId?: string;
      ipAddress?: string;
      userAgent?: string;
    }): Promise<{ mode: "SIGNIN" | "LINK"; session: IssuedSession }> {
      const db = requireDb();
      if (!googleProvider?.isConfigured) {
        throw new AppError({
          statusCode: 503,
          code: "CONFIGURATION_UNAVAILABLE",
          message: "Google Sign-In is not configured on this server.",
        });
      }

      const stateHash = hashOpaqueToken(input.state);
      const now = new Date();
      const txRecord = await db.$transaction(async (tx) => {
        const existing = await tx.googleOAuthTransaction.findUnique({ where: { stateHash } });
        if (!existing || existing.consumedAt !== null || existing.expiresAt <= now) {
          return null;
        }
        const updated = await tx.googleOAuthTransaction.updateMany({
          where: { id: existing.id, consumedAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        });
        return updated.count === 1 ? existing : null;
      });

      if (!txRecord) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "Google authentication state is invalid or expired.",
        });
      }

      const claims = await googleProvider.exchangeCodeAndVerifyIdToken({
        code: input.code,
        codeVerifier: txRecord.codeVerifier,
        expectedNonce: txRecord.nonce,
      });

      if (txRecord.mode === "LINK") {
        if (!txRecord.userId) {
          throw new AppError({
            statusCode: 401,
            code: "UNAUTHORIZED",
            message: "Authenticated user required for Google account linking.",
          });
        }
        const existingGoogleOwner = await db.user.findUnique({
          where: { googleSubject: claims.sub },
        });
        if (existingGoogleOwner && existingGoogleOwner.id !== txRecord.userId) {
          throw new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message: "This Google account is already linked to another user.",
          });
        }
        const linkedUser = await db.user.update({
          where: { id: txRecord.userId },
          data: {
            googleSubject: claims.sub,
            googleEmail: claims.email,
            emailVerifiedAt: new Date(),
          },
        });
        const session = await issueSession({
          db,
          user: linkedUser,
          ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
          ...(input.userAgent ? { userAgent: input.userAgent } : {}),
        });
        await audit.record({
          userId: linkedUser.id,
          eventType: "LOGIN_SUCCEEDED",
          actorType: "USER",
          targetResourceType: "user",
          targetResourceId: linkedUser.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "SUCCESS",
          metadata: { provider: "google", action: "linked" },
        });
        return { mode: "LINK", session };
      }

      // SIGNIN mode: match ONLY by stable Google provider subject (never auto-link by email).
      let user = await db.user.findUnique({ where: { googleSubject: claims.sub } });
      if (user) {
        if (user.status !== "ACTIVE") {
          throw new AppError({
            statusCode: 403,
            code: "FORBIDDEN",
            message: "Account is disabled",
          });
        }
        if (user.googleEmail !== claims.email) {
          user = await db.user.update({
            where: { id: user.id },
            data: { googleEmail: claims.email },
          });
        }
        if (input.priorSessionToken) {
          await db.userSession.updateMany({
            where: { tokenHash: hashOpaqueToken(input.priorSessionToken), revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
      } else {
        const collision = await db.user.findUnique({ where: { email: claims.email } });
        if (collision) {
          await audit.record({
            userId: collision.id,
            eventType: "LOGIN_FAILED",
            actorType: "USER",
            targetResourceType: "user",
            targetResourceId: collision.id,
            ...(input.correlationId ? { correlationId: input.correlationId } : {}),
            outcome: "DENIED",
            metadata: { provider: "google", reason: "auto_link_blocked" },
          });
          throw new AppError({
            statusCode: 409,
            code: "CONFLICT",
            message:
              "An account with this email already exists. Sign in with your password first and link Google in Account settings.",
          });
        }

        user = await db.user.create({
          data: {
            email: claims.email,
            displayName: claims.displayName,
            googleSubject: claims.sub,
            googleEmail: claims.email,
            emailVerifiedAt: new Date(),
            passwordHash: null,
          },
        });
        await audit.record({
          userId: user.id,
          eventType: "USER_REGISTERED",
          actorType: "USER",
          targetResourceType: "user",
          targetResourceId: user.id,
          ...(input.correlationId ? { correlationId: input.correlationId } : {}),
          outcome: "SUCCESS",
          metadata: { provider: "google" },
        });
      }

      const session = await issueSession({
        db,
        user,
        ...(input.ipAddress ? { ipAddress: input.ipAddress } : {}),
        ...(input.userAgent ? { userAgent: input.userAgent } : {}),
      });
      await audit.record({
        userId: user.id,
        eventType: "LOGIN_SUCCEEDED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: user.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { provider: "google" },
      });
      return { mode: "SIGNIN", session };
    },

    async unlinkGoogleAccount(userId: string, correlationId?: string): Promise<UserProfile> {
      const db = requireDb();
      const user = await db.user.findUnique({ where: { id: userId } });
      if (!user) {
        throw new AppError({ statusCode: 404, code: "NOT_FOUND", message: "User not found" });
      }
      if (!user.passwordHash) {
        throw new AppError({
          statusCode: 409,
          code: "INVALID_STATE",
          message: "Cannot unlink Google on an account without a password.",
        });
      }
      const updated = await db.user.update({
        where: { id: userId },
        data: { googleSubject: null, googleEmail: null },
      });
      await audit.record({
        userId,
        eventType: "SESSION_REVOKED",
        actorType: "USER",
        targetResourceType: "user",
        targetResourceId: userId,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { provider: "google", action: "unlinked" },
      });
      return toUserProfile(updated);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
