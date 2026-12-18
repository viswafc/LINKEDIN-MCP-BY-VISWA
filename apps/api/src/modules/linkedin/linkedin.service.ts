import { randomUUID } from "node:crypto";
import type {
  LinkedAccount,
  LinkedAccountStatus,
  PrismaClient,
  PublishingAuthorizationMode,
} from "@prisma/client";
import type { LinkedAccountPermissions, LinkedAccountSummary } from "@linkedin-mcp/shared";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import type { CredentialVault } from "../../security/credentialVault.js";
import { generateOpaqueToken, hashOpaqueToken } from "../../security/cryptoTokens.js";
import type { AuditService } from "../audit/audit.service.js";
import type { LinkedInProviderAdapter } from "./linkedinProvider.js";

function computeEffectiveStatus(account: LinkedAccount): LinkedAccountStatus {
  if (
    account.status === "CONNECTED" &&
    account.tokenExpiresAt !== null &&
    account.tokenExpiresAt <= new Date()
  ) {
    return "REAUTHORIZATION_REQUIRED";
  }
  return account.status;
}

function toAccountSummary(account: LinkedAccount): LinkedAccountSummary {
  return {
    id: account.id,
    provider: "linkedin",
    providerSubject: account.providerSubject,
    displayName: account.displayName,
    email: account.email,
    avatarUrl: account.avatarUrl,
    grantedScopes: account.grantedScopes,
    status: computeEffectiveStatus(account),
    publishingMode: account.publishingMode,
    directPublishEnabledAt: account.directPublishEnabledAt?.toISOString() ?? null,
    tokenExpiresAt: account.tokenExpiresAt?.toISOString() ?? null,
    lastValidatedAt: account.lastValidatedAt?.toISOString() ?? null,
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

function buildAad(userId: string, linkedAccountId: string, keyVersion: number): string {
  return `${userId}:${linkedAccountId}:${keyVersion}`;
}

export function createLinkedInService(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  vault: CredentialVault;
  provider: LinkedInProviderAdapter;
  audit: AuditService;
}) {
  const { prisma, config, vault, provider, audit } = deps;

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

  function requireLinkedInConfig(): {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    scopes: string[];
  } {
    if (!config.LINKEDIN_CLIENT_ID || !config.LINKEDIN_CLIENT_SECRET) {
      throw new AppError({
        statusCode: 503,
        code: "CONFIGURATION_UNAVAILABLE",
        message: "LinkedIn OAuth is not configured on this server",
      });
    }
    return {
      clientId: config.LINKEDIN_CLIENT_ID,
      clientSecret: config.LINKEDIN_CLIENT_SECRET,
      redirectUri: config.LINKEDIN_REDIRECT_URI,
      scopes: config.LINKEDIN_SCOPES,
    };
  }

  return {
    async initiateConnection(params: {
      userId: string;
      sessionId: string;
      correlationId?: string;
    }): Promise<{ authorizeUrl: string; expiresAt: string }> {
      const db = requireDb();
      const li = requireLinkedInConfig();

      const state = generateOpaqueToken(32);
      const nonce = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + 10 * 60_000);

      await db.linkedInOAuthTransaction.create({
        data: {
          userId: params.userId,
          sessionId: params.sessionId,
          stateHash: hashOpaqueToken(state),
          nonceHash: hashOpaqueToken(nonce),
          redirectUri: li.redirectUri,
          requestedScopes: li.scopes,
          expiresAt,
        },
      });

      const authorizeUrl = provider.buildAuthorizationUrl({
        clientId: li.clientId,
        redirectUri: li.redirectUri,
        scopes: li.scopes,
        state,
        nonce,
      });

      await audit.record({
        userId: params.userId,
        eventType: "LINKEDIN_CONNECTION_STARTED",
        actorType: "USER",
        ...(params.correlationId ? { correlationId: params.correlationId } : {}),
        outcome: "SUCCESS",
      });

      return { authorizeUrl, expiresAt: expiresAt.toISOString() };
    },

    async handleCallback(params: {
      userId: string;
      sessionId: string;
      state?: string;
      code?: string;
      error?: string;
      errorDescription?: string;
      correlationId?: string;
    }): Promise<LinkedAccountSummary> {
      const db = requireDb();
      const li = requireLinkedInConfig();

      if (!params.state) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "Missing OAuth state parameter",
        });
      }

      const stateHash = hashOpaqueToken(params.state);
      const txRecord = await db.linkedInOAuthTransaction.findUnique({ where: { stateHash } });

      if (!txRecord || txRecord.consumedAt !== null || txRecord.expiresAt <= new Date()) {
        await audit.record({
          userId: params.userId,
          eventType: "LINKEDIN_CONNECTION_FAILED",
          actorType: "USER",
          ...(params.correlationId ? { correlationId: params.correlationId } : {}),
          outcome: "FAILURE",
          metadata: { reason: "invalid_or_expired_state" },
        });
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "OAuth state is invalid, expired, or already used",
        });
      }

      if (txRecord.userId !== params.userId || txRecord.sessionId !== params.sessionId) {
        await audit.record({
          userId: params.userId,
          eventType: "AUTHORIZATION_DENIED",
          actorType: "USER",
          ...(params.correlationId ? { correlationId: params.correlationId } : {}),
          outcome: "DENIED",
          metadata: { reason: "cross_user_or_session_oauth_state" },
        });
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "OAuth transaction does not belong to the active user session",
        });
      }

      // Mark transaction consumed atomically before external token exchange (single-use).
      const consumed = await db.linkedInOAuthTransaction.updateMany({
        where: { id: txRecord.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "OAuth state is invalid, expired, or already used",
        });
      }

      if (params.error) {
        await audit.record({
          userId: params.userId,
          eventType: "LINKEDIN_CONNECTION_FAILED",
          actorType: "USER",
          ...(params.correlationId ? { correlationId: params.correlationId } : {}),
          outcome: "FAILURE",
          metadata: { providerError: params.error },
        });
        throw new AppError({
          statusCode: 400,
          code: "PROVIDER_ERROR",
          message: `LinkedIn authorization denied: ${params.error}`,
        });
      }

      if (!params.code) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Missing LinkedIn authorization code",
        });
      }

      const tokenRes = await provider.exchangeAuthorizationCode({
        clientId: li.clientId,
        clientSecret: li.clientSecret,
        redirectUri: txRecord.redirectUri,
        code: params.code,
      });

      const userInfo = await provider.fetchUserInfo(tokenRes.access_token);
      const grantedScopes = tokenRes.scope
        ? tokenRes.scope.split(/[\s,]+/).filter(Boolean)
        : txRecord.requestedScopes;
      const tokenExpiresAt = new Date(Date.now() + tokenRes.expires_in * 1000);

      // Enforce account ownership policy: prevent silent reassignment across users.
      const existingBySubject = await db.linkedAccount.findUnique({
        where: {
          provider_providerSubject: {
            provider: "linkedin",
            providerSubject: userInfo.sub,
          },
        },
      });

      if (existingBySubject && existingBySubject.userId !== params.userId) {
        await audit.record({
          userId: params.userId,
          eventType: "AUTHORIZATION_DENIED",
          actorType: "USER",
          targetResourceType: "linked_account",
          targetResourceId: existingBySubject.id,
          ...(params.correlationId ? { correlationId: params.correlationId } : {}),
          outcome: "DENIED",
          metadata: { reason: "linkedin_account_owned_by_another_user" },
        });
        throw new AppError({
          statusCode: 409,
          code: "CONFLICT",
          message: "This LinkedIn account is already connected to a different user",
        });
      }

      const accountId = existingBySubject?.id ?? randomUUID();
      const aad = buildAad(params.userId, accountId, vault.currentKeyVersion);
      const encAccess = vault.encrypt(tokenRes.access_token, aad);
      const encRefresh = tokenRes.refresh_token ? vault.encrypt(tokenRes.refresh_token, aad) : null;

      const saved = await db.$transaction(async (tx) => {
        const account = existingBySubject
          ? await tx.linkedAccount.update({
              where: { id: accountId },
              data: {
                displayName: userInfo.name ?? null,
                email: userInfo.email ?? null,
                avatarUrl: userInfo.picture ?? null,
                grantedScopes,
                status: "CONNECTED",
                tokenExpiresAt,
                lastValidatedAt: new Date(),
              },
            })
          : await tx.linkedAccount.create({
              data: {
                id: accountId,
                userId: params.userId,
                provider: "linkedin",
                providerSubject: userInfo.sub,
                displayName: userInfo.name ?? null,
                email: userInfo.email ?? null,
                avatarUrl: userInfo.picture ?? null,
                grantedScopes,
                status: "CONNECTED",
                tokenExpiresAt,
                lastValidatedAt: new Date(),
              },
            });

        await tx.encryptedCredential.upsert({
          where: { linkedAccountId: account.id },
          update: {
            accessTokenCiphertext: new Uint8Array(encAccess.ciphertext),
            accessTokenIv: new Uint8Array(encAccess.iv),
            accessTokenTag: new Uint8Array(encAccess.tag),
            refreshTokenCiphertext: encRefresh ? new Uint8Array(encRefresh.ciphertext) : null,
            refreshTokenIv: encRefresh ? new Uint8Array(encRefresh.iv) : null,
            refreshTokenTag: encRefresh ? new Uint8Array(encRefresh.tag) : null,
            keyVersion: encAccess.keyVersion,
            expiresAt: tokenExpiresAt,
            status: "ACTIVE",
          },
          create: {
            linkedAccountId: account.id,
            accessTokenCiphertext: new Uint8Array(encAccess.ciphertext),
            accessTokenIv: new Uint8Array(encAccess.iv),
            accessTokenTag: new Uint8Array(encAccess.tag),
            refreshTokenCiphertext: encRefresh ? new Uint8Array(encRefresh.ciphertext) : null,
            refreshTokenIv: encRefresh ? new Uint8Array(encRefresh.iv) : null,
            refreshTokenTag: encRefresh ? new Uint8Array(encRefresh.tag) : null,
            keyVersion: encAccess.keyVersion,
            expiresAt: tokenExpiresAt,
            status: "ACTIVE",
          },
        });

        return account;
      });

      await audit.record({
        userId: params.userId,
        eventType: "LINKEDIN_CONNECTION_SUCCEEDED",
        actorType: "USER",
        targetResourceType: "linked_account",
        targetResourceId: saved.id,
        ...(params.correlationId ? { correlationId: params.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { grantedScopes },
      });

      return toAccountSummary(saved);
    },

    async listAccounts(userId: string): Promise<LinkedAccountSummary[]> {
      const db = requireDb();
      const accounts = await db.linkedAccount.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
      });
      return accounts.map(toAccountSummary);
    },

    async getAccount(userId: string, accountId: string): Promise<LinkedAccountSummary> {
      const db = requireDb();
      const account = await db.linkedAccount.findFirst({
        where: { id: accountId, userId },
      });
      if (!account) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "LinkedIn account not found",
        });
      }
      return toAccountSummary(account);
    },

    async getAccountPermissions(
      userId: string,
      accountId: string,
    ): Promise<LinkedAccountPermissions> {
      const account = await this.getAccount(userId, accountId);
      const scopes = new Set(account.grantedScopes);
      const active = account.status === "CONNECTED";

      return {
        accountId: account.id,
        status: account.status,
        grantedScopes: account.grantedScopes,
        capabilities: {
          canResolveIdentity: active && scopes.has("openid"),
          canPublishPersonalText: active && scopes.has("w_member_social"),
          canPublishOrganization: active && scopes.has("w_organization_social"),
          canReadAnalytics:
            active && (scopes.has("r_member_social") || scopes.has("r_organization_social")),
        },
        tokenExpiresAt: account.tokenExpiresAt,
        reauthorizationRequired:
          account.status === "EXPIRED" || account.status === "REAUTHORIZATION_REQUIRED",
      };
    },

    async disconnectAccount(
      userId: string,
      accountId: string,
      correlationId?: string,
    ): Promise<{
      accountId: string;
      status: "DISCONNECTED";
      providerRevocationSupported: false;
      notice: string;
    }> {
      const db = requireDb();
      const account = await db.linkedAccount.findFirst({
        where: { id: accountId, userId },
      });
      if (!account) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "LinkedIn account not found",
        });
      }

      const now = new Date();
      await db.$transaction(async (tx) => {
        await tx.encryptedCredential.deleteMany({
          where: { linkedAccountId: account.id },
        });
        const pendingSchedules = await tx.scheduledPublication.findMany({
          where: { linkedAccountId: account.id, status: "SCHEDULED" },
          select: { id: true, approvalId: true },
        });
        if (pendingSchedules.length > 0) {
          await tx.scheduledPublication.updateMany({
            where: { id: { in: pendingSchedules.map((s) => s.id) }, status: "SCHEDULED" },
            data: {
              status: "CANCELLED",
              cancelledAt: now,
              lastErrorMessage: "Cancelled automatically when LinkedIn account was disconnected.",
            },
          });
          await tx.publicationApproval.updateMany({
            where: { id: { in: pendingSchedules.map((s) => s.approvalId) }, status: "PENDING" },
            data: { status: "REVOKED", revokedAt: now },
          });
        }
        await tx.linkedAccount.update({
          where: { id: account.id },
          data: {
            status: "DISCONNECTED",
            tokenExpiresAt: null,
          },
        });
      });

      await audit.record({
        userId,
        eventType: "LINKEDIN_ACCOUNT_DISCONNECTED",
        actorType: "USER",
        targetResourceType: "linked_account",
        targetResourceId: account.id,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });

      return {
        accountId: account.id,
        status: "DISCONNECTED",
        providerRevocationSupported: false,
        notice:
          "Local encrypted credentials have been deleted. To revoke LinkedIn-side consent as well, remove this app in your LinkedIn account Permitted Services settings.",
      };
    },

    async updatePublishingPolicy(input: {
      userId: string;
      accountId: string;
      publishingMode: PublishingAuthorizationMode;
      actorType: "USER" | "MCP_CLIENT";
      correlationId?: string;
    }): Promise<LinkedAccountSummary> {
      const db = requireDb();
      if (input.actorType !== "USER" && input.publishingMode === "DIRECT") {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message:
            "AI clients cannot enable direct publishing. Enable Direct Publishing Mode from your Account settings.",
        });
      }

      const existing = await db.linkedAccount.findFirst({
        where: { id: input.accountId, userId: input.userId },
      });
      if (!existing) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "LinkedIn account not found",
        });
      }

      const updated = await db.linkedAccount.update({
        where: { id: existing.id },
        data: {
          publishingMode: input.publishingMode,
          directPublishEnabledAt: input.publishingMode === "DIRECT" ? new Date() : null,
        },
      });

      await audit.record({
        userId: input.userId,
        eventType: "PUBLISHING_POLICY_UPDATED",
        actorType: input.actorType,
        targetResourceType: "linked_account",
        targetResourceId: existing.id,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: {
          previousMode: existing.publishingMode,
          publishingMode: input.publishingMode,
        },
      });

      return toAccountSummary(updated);
    },
  };
}

export type LinkedInService = ReturnType<typeof createLinkedInService>;
