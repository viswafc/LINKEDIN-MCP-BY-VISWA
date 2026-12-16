import { randomUUID } from "node:crypto";
import type { OAuthTokenVerifier } from "@modelcontextprotocol/express";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import type { PrismaClient } from "@prisma/client";
import { jwtVerify, SignJWT } from "jose";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  verifyPkceS256,
} from "../../security/cryptoTokens.js";
import type { AuditService } from "../audit/audit.service.js";

const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 3_600_000; // 30 days
const ALLOWED_MCP_SCOPES = new Set<string>([
  "account:read",
  "account:manage",
  "draft:read",
  "draft:write",
  "publish:request",
  "publish:execute",
  "schedule:manage",
]);

export function createOAuth21Service(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  audit: AuditService;
}) {
  const { prisma, config, audit } = deps;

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

  function getSigningKey(): Uint8Array {
    const secret = config.JWT_SIGNING_SECRET;
    if (!secret || secret.length < 32) {
      throw new AppError({
        statusCode: 503,
        code: "CONFIGURATION_UNAVAILABLE",
        message: "JWT_SIGNING_SECRET is not configured",
      });
    }
    return new TextEncoder().encode(secret);
  }

  async function signAccessToken(params: {
    userId: string;
    clientId: string;
    grantId: string;
    scopes: string[];
    resource: string;
  }): Promise<{ accessToken: string; expiresAtSeconds: number }> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expiresAtSeconds = nowSeconds + ACCESS_TOKEN_TTL_SECONDS;
    const accessToken = await new SignJWT({
      scope: params.scopes.join(" "),
      client_id: params.clientId,
      grant_id: params.grantId,
    })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setIssuer(config.effectiveIssuerUrl)
      .setAudience(params.resource)
      .setSubject(params.userId)
      .setJti(randomUUID())
      .setIssuedAt(nowSeconds)
      .setExpirationTime(expiresAtSeconds)
      .sign(getSigningKey());

    return { accessToken, expiresAtSeconds };
  }

  const tokenVerifier: OAuthTokenVerifier = {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      const db = requireDb();
      let payload;
      try {
        const verified = await jwtVerify(token, getSigningKey(), {
          issuer: config.effectiveIssuerUrl,
          audience: config.effectiveMcpResourceUrl,
        });
        payload = verified.payload;
      } catch {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid or expired bearer token");
      }

      const grantId = typeof payload["grant_id"] === "string" ? payload["grant_id"] : null;
      const clientId = typeof payload["client_id"] === "string" ? payload["client_id"] : null;
      const userId = payload.sub ?? null;

      if (!grantId || !clientId || !userId || !payload.exp) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Malformed bearer token claims");
      }

      const grant = await db.authorizationGrant.findUnique({
        where: { id: grantId },
        include: { user: { select: { status: true } } },
      });
      if (
        !grant ||
        grant.revokedAt !== null ||
        grant.userId !== userId ||
        grant.user.status !== "ACTIVE"
      ) {
        throw new OAuthError(
          OAuthErrorCode.InvalidToken,
          "Authorization grant is revoked or invalid",
        );
      }

      const jwtScopes =
        typeof payload["scope"] === "string" ? payload["scope"].split(/\s+/).filter(Boolean) : [];
      // Intersect JWT claims with PostgreSQL grant record so a forged/stale scope claim cannot escalate privileges.
      const scopes = jwtScopes.filter((s) => grant.scopes.includes(s));

      return {
        token,
        clientId,
        scopes,
        expiresAt: payload.exp,
        resource: new URL(config.effectiveMcpResourceUrl),
        extra: {
          userId,
          grantId,
        },
      };
    },
  };

  return {
    tokenVerifier,

    getSupportedScopes(): readonly string[] {
      return [...ALLOWED_MCP_SCOPES];
    },

    async validateAuthorizeRequest(input: {
      clientId: string;
      redirectUri: string;
      resource: string;
      scopes: string[];
      codeChallengeMethod: string;
    }): Promise<{ clientName: string; grantedScopes: string[] }> {
      const db = requireDb();
      if (input.codeChallengeMethod !== "S256") {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "PKCE code_challenge_method must be S256",
        });
      }
      if (input.resource !== config.effectiveMcpResourceUrl) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Invalid OAuth resource indicator",
        });
      }
      const client = await db.oAuthClient.findUnique({ where: { clientId: input.clientId } });
      if (!client || !client.redirectUris.includes(input.redirectUri)) {
        throw new AppError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: "Unknown client_id or unregistered redirect_uri",
        });
      }
      const unsupported = input.scopes.filter((s) => !ALLOWED_MCP_SCOPES.has(s));
      const grantedScopes = Array.from(
        new Set(input.scopes.filter((s) => ALLOWED_MCP_SCOPES.has(s))),
      );
      if (unsupported.length > 0 || grantedScopes.length === 0) {
        throw new AppError({
          statusCode: 400,
          code: "INSUFFICIENT_SCOPE",
          message: "Requested OAuth scopes are missing or unsupported",
        });
      }
      return { clientName: client.clientName, grantedScopes };
    },

    async registerClient(input: {
      clientName: string;
      redirectUris: string[];
      tokenEndpointAuthMethod?: string;
    }) {
      const db = requireDb();
      for (const uri of input.redirectUris) {
        const parsed = new URL(uri);
        if (
          parsed.protocol !== "https:" &&
          parsed.hostname !== "localhost" &&
          parsed.hostname !== "127.0.0.1"
        ) {
          throw new AppError({
            statusCode: 400,
            code: "VALIDATION_ERROR",
            message:
              "Redirect URIs must use HTTPS (or localhost/127.0.0.1 for local native clients)",
          });
        }
      }

      const clientId = `mcp_${generateOpaqueToken(16)}`;
      const created = await db.oAuthClient.create({
        data: {
          clientId,
          clientName: input.clientName,
          redirectUris: input.redirectUris,
          grantTypes: ["authorization_code", "refresh_token"],
          tokenEndpointAuthMethod: input.tokenEndpointAuthMethod ?? "none",
        },
      });

      return {
        client_id: created.clientId,
        client_name: created.clientName,
        redirect_uris: created.redirectUris,
        grant_types: created.grantTypes,
        token_endpoint_auth_method: created.tokenEndpointAuthMethod,
      };
    },

    async createAuthorizationCode(input: {
      userId: string;
      clientId: string;
      redirectUri: string;
      resource: string;
      scopes: string[];
      codeChallenge: string;
      codeChallengeMethod: string;
      correlationId?: string;
    }): Promise<{ code: string; expiresAt: string }> {
      const db = requireDb();
      const { grantedScopes } = await this.validateAuthorizeRequest(input);
      const client = { clientId: input.clientId };

      const rawCode = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + 5 * 60_000);

      await db.authorizationCode.create({
        data: {
          codeHash: hashOpaqueToken(rawCode),
          clientId: client.clientId,
          userId: input.userId,
          redirectUri: input.redirectUri,
          resource: input.resource,
          scopes: grantedScopes,
          codeChallenge: input.codeChallenge,
          codeChallengeMethod: "S256",
          expiresAt,
        },
      });

      await audit.record({
        userId: input.userId,
        eventType: "AI_CLIENT_AUTHORIZED",
        actorType: "USER",
        targetResourceType: "oauth_client",
        targetResourceId: client.clientId,
        ...(input.correlationId ? { correlationId: input.correlationId } : {}),
        outcome: "SUCCESS",
        metadata: { scopes: grantedScopes },
      });

      return { code: rawCode, expiresAt: expiresAt.toISOString() };
    },

    async exchangeAuthorizationCode(input: {
      code: string;
      clientId: string;
      redirectUri: string;
      codeVerifier: string;
      resource?: string;
    }) {
      const db = requireDb();
      const record = await db.authorizationCode.findUnique({
        where: { codeHash: hashOpaqueToken(input.code) },
      });

      if (record && record.consumedAt !== null) {
        const now = new Date();
        await db.$transaction([
          db.authorizationGrant.updateMany({
            where: { userId: record.userId, clientId: record.clientId, revokedAt: null },
            data: { revokedAt: now },
          }),
          db.refreshToken.updateMany({
            where: {
              grant: { userId: record.userId, clientId: record.clientId },
              revokedAt: null,
            },
            data: { revokedAt: now },
          }),
        ]);
        await audit.record({
          userId: record.userId,
          eventType: "AUTHORIZATION_DENIED",
          actorType: "SYSTEM",
          targetResourceType: "oauth_client",
          targetResourceId: record.clientId,
          outcome: "DENIED",
          metadata: { reason: "authorization_code_replay" },
        });
      }

      if (
        !record ||
        record.consumedAt !== null ||
        record.expiresAt <= new Date() ||
        record.clientId !== input.clientId ||
        record.redirectUri !== input.redirectUri ||
        (input.resource && input.resource !== record.resource)
      ) {
        throw new AppError({
          statusCode: 400,
          code: "INVALID_STATE",
          message: "Authorization code is invalid or expired",
        });
      }

      if (!verifyPkceS256(input.codeVerifier, record.codeChallenge)) {
        throw new AppError({
          statusCode: 400,
          code: "UNAUTHORIZED",
          message: "PKCE verification failed",
        });
      }

      const rawRefresh = generateOpaqueToken(32);
      const now = new Date();
      const grant = await db.$transaction(async (tx) => {
        const consumed = await tx.authorizationCode.updateMany({
          where: { id: record.id, consumedAt: null },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) {
          throw new AppError({
            statusCode: 400,
            code: "INVALID_STATE",
            message: "Authorization code is invalid or expired",
          });
        }

        const createdGrant = await tx.authorizationGrant.create({
          data: {
            userId: record.userId,
            clientId: record.clientId,
            scopes: record.scopes,
            resource: record.resource,
          },
        });

        await tx.refreshToken.create({
          data: {
            grantId: createdGrant.id,
            tokenHash: hashOpaqueToken(rawRefresh),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
          },
        });

        return createdGrant;
      });

      const { accessToken } = await signAccessToken({
        userId: grant.userId,
        clientId: grant.clientId,
        grantId: grant.id,
        scopes: grant.scopes,
        resource: grant.resource,
      });

      return {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: rawRefresh,
        scope: grant.scopes.join(" "),
      };
    },

    async rotateRefreshToken(input: { refreshToken: string; clientId: string }) {
      const db = requireDb();
      const tokenRecord = await db.refreshToken.findUnique({
        where: { tokenHash: hashOpaqueToken(input.refreshToken) },
        include: { grant: true },
      });

      if (tokenRecord && tokenRecord.rotatedAt !== null) {
        const now = new Date();
        await db.$transaction([
          db.authorizationGrant.updateMany({
            where: { id: tokenRecord.grantId, revokedAt: null },
            data: { revokedAt: now },
          }),
          db.refreshToken.updateMany({
            where: { grantId: tokenRecord.grantId, revokedAt: null },
            data: { revokedAt: now },
          }),
        ]);
        await audit.record({
          userId: tokenRecord.grant.userId,
          eventType: "AI_CLIENT_ACCESS_REVOKED",
          actorType: "SYSTEM",
          targetResourceType: "authorization_grant",
          targetResourceId: tokenRecord.grantId,
          outcome: "DENIED",
          metadata: { reason: "refresh_token_reuse_detected" },
        });
      }

      if (
        !tokenRecord ||
        tokenRecord.revokedAt !== null ||
        tokenRecord.rotatedAt !== null ||
        tokenRecord.expiresAt <= new Date() ||
        tokenRecord.grant.revokedAt !== null ||
        tokenRecord.grant.clientId !== input.clientId
      ) {
        throw new AppError({
          statusCode: 400,
          code: "UNAUTHORIZED",
          message: "Refresh token is invalid, expired, or revoked",
        });
      }

      const nextRefresh = generateOpaqueToken(32);
      const now = new Date();
      await db.$transaction(async (tx) => {
        const rotated = await tx.refreshToken.updateMany({
          where: { id: tokenRecord.id, rotatedAt: null, revokedAt: null },
          data: { rotatedAt: now },
        });
        if (rotated.count !== 1) {
          throw new AppError({
            statusCode: 400,
            code: "UNAUTHORIZED",
            message: "Refresh token is invalid, expired, or revoked",
          });
        }
        await tx.refreshToken.create({
          data: {
            grantId: tokenRecord.grantId,
            tokenHash: hashOpaqueToken(nextRefresh),
            expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
          },
        });
      });

      const { accessToken } = await signAccessToken({
        userId: tokenRecord.grant.userId,
        clientId: tokenRecord.grant.clientId,
        grantId: tokenRecord.grant.id,
        scopes: tokenRecord.grant.scopes,
        resource: tokenRecord.grant.resource,
      });

      return {
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: nextRefresh,
        scope: tokenRecord.grant.scopes.join(" "),
      };
    },

    async listUserGrants(userId: string) {
      const db = requireDb();
      return db.authorizationGrant.findMany({
        where: { userId, revokedAt: null },
        include: { client: { select: { clientName: true } } },
        orderBy: { createdAt: "desc" },
      });
    },

    async revokeGrant(userId: string, grantId: string, correlationId?: string): Promise<void> {
      const db = requireDb();
      const grant = await db.authorizationGrant.findFirst({
        where: { id: grantId, userId },
      });
      if (!grant) {
        throw new AppError({
          statusCode: 404,
          code: "NOT_FOUND",
          message: "Authorization grant not found",
        });
      }

      const now = new Date();
      await db.$transaction([
        db.authorizationGrant.update({
          where: { id: grant.id },
          data: { revokedAt: now },
        }),
        db.refreshToken.updateMany({
          where: { grantId: grant.id, revokedAt: null },
          data: { revokedAt: now },
        }),
      ]);

      await audit.record({
        userId,
        eventType: "AI_CLIENT_ACCESS_REVOKED",
        actorType: "USER",
        targetResourceType: "authorization_grant",
        targetResourceId: grant.id,
        ...(correlationId ? { correlationId } : {}),
        outcome: "SUCCESS",
      });
    },
  };
}

export type OAuth21Service = ReturnType<typeof createOAuth21Service>;
