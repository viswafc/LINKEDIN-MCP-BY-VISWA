import { isIP } from "node:net";
import { randomUUID } from "node:crypto";
import type { OAuthTokenVerifier } from "@modelcontextprotocol/express";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import type { Prisma, PrismaClient } from "@prisma/client";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
  SignJWT,
  type JSONWebKeySet,
  type JWK,
} from "jose";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import {
  generateOpaqueToken,
  hashOpaqueToken,
  verifyPkceS256,
} from "../../security/cryptoTokens.js";
import type { CredentialVault, EncryptedPayload } from "../../security/credentialVault.js";
import type { AuditService } from "../audit/audit.service.js";

const REFRESH_TOKEN_TTL_MS = 30 * 24 * 3_600_000; // 30 days
const ALLOWED_ASYMMETRIC_ALGS = ["RS256", "ES256"] as const;
const ALLOWED_MCP_SCOPES = new Set<string>([
  "account:read",
  "account:manage",
  "draft:read",
  "draft:write",
  "publish:request",
  "publish:execute",
  "schedule:manage",
]);

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function serializeEncryptedPayload(payload: EncryptedPayload): string {
  return JSON.stringify({
    ciphertext: payload.ciphertext.toString("base64"),
    iv: payload.iv.toString("base64"),
    tag: payload.tag.toString("base64"),
    keyVersion: payload.keyVersion,
  });
}

function deserializeEncryptedPayload(raw: string): EncryptedPayload {
  const parsed = JSON.parse(raw) as {
    ciphertext: string;
    iv: string;
    tag: string;
    keyVersion: number;
  };
  return {
    ciphertext: Buffer.from(parsed.ciphertext, "base64"),
    iv: Buffer.from(parsed.iv, "base64"),
    tag: Buffer.from(parsed.tag, "base64"),
    keyVersion: parsed.keyVersion,
  };
}

function validateRedirectUri(uri: string): void {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Invalid redirect URI format",
    });
  }
  if (parsed.hash !== "" || parsed.username !== "" || parsed.password !== "") {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Redirect URIs must not contain fragments or embedded credentials",
    });
  }
  if (
    parsed.protocol !== "https:" &&
    !(parsed.protocol === "http:" && isLoopbackHost(parsed.hostname))
  ) {
    throw new AppError({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message:
        "Redirect URIs must use HTTPS (or http://localhost / http://127.0.0.1 for local native clients)",
    });
  }
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const bare = lower.startsWith("[") && lower.endsWith("]") ? lower.slice(1, -1) : lower;
  const ipType = isIP(bare);
  if (ipType === 4) {
    const parts = bare.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    return (
      a === 127 ||
      a === 10 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (ipType === 6) {
    return (
      bare === "::1" ||
      bare === "::" ||
      bare.startsWith("fe80:") ||
      bare.startsWith("fc") ||
      bare.startsWith("fd")
    );
  }
  return false;
}

export function createOAuth21Service(deps: {
  prisma: PrismaClient | null;
  config: AppConfig;
  vault: CredentialVault;
  audit: AuditService;
  fetchImpl?: typeof fetch;
}) {
  const { prisma, config, vault, audit, fetchImpl = fetch } = deps;
  type ActiveKeyEntry = {
    kid: string;
    alg: "RS256" | "ES256";
    privateKey: Awaited<ReturnType<typeof importJWK>>;
  };
  let cachedActiveKey: ActiveKeyEntry | null = null;
  let activeKeyPromise: Promise<ActiveKeyEntry> | null = null;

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

  async function generateEncryptedSigningKey(alg: "RS256" | "ES256") {
    const { publicKey, privateKey } = await generateKeyPair(alg, {
      extractable: true,
      ...(alg === "RS256" ? { modulusLength: 2048 } : {}),
    });
    const exportedPublic = await exportJWK(publicKey);
    const exportedPrivate = await exportJWK(privateKey);
    const kid = `key_${generateOpaqueToken(12)}`;
    const publicJwk: JWK = { ...exportedPublic, kid, use: "sig", alg };
    const privateJwk: JWK = { ...exportedPrivate, kid, use: "sig", alg };
    const encryptedPrivateKey = serializeEncryptedPayload(
      vault.encrypt(JSON.stringify(privateJwk), `oauth_signing_key:${kid}`),
    );
    return { kid, alg, publicJwk, privateKey, encryptedPrivateKey };
  }

  async function ensureActiveSigningKey(): Promise<ActiveKeyEntry> {
    const db = requireDb();
    if (cachedActiveKey && cachedActiveKey.alg === config.OAUTH_SIGNING_ALG) {
      return cachedActiveKey;
    }
    if (activeKeyPromise) {
      return activeKeyPromise;
    }

    activeKeyPromise = (async () => {
      try {
        const existing = await db.oAuthSigningKey.findFirst({
          where: { status: "ACTIVE", algorithm: config.OAUTH_SIGNING_ALG },
          orderBy: { createdAt: "desc" },
        });

        if (existing) {
          const decrypted = vault.decrypt(
            deserializeEncryptedPayload(existing.encryptedPrivateKey),
            `oauth_signing_key:${existing.kid}`,
          );
          const parsedJwk = JSON.parse(decrypted) as JWK;
          const privateKey = await importJWK(parsedJwk, existing.algorithm);
          cachedActiveKey = {
            kid: existing.kid,
            alg: existing.algorithm as "RS256" | "ES256",
            privateKey,
          };
          return cachedActiveKey;
        }

        const generated = await generateEncryptedSigningKey(config.OAUTH_SIGNING_ALG);
        const now = new Date();
        // Coordinate multi-instance cold-start key creation via PostgreSQL transaction advisory lock.
        const lockedEntry = await db.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(8421001)`;
          const raceWinner = await tx.oAuthSigningKey.findFirst({
            where: { status: "ACTIVE", algorithm: config.OAUTH_SIGNING_ALG },
            orderBy: { createdAt: "desc" },
          });
          if (raceWinner) {
            const decrypted = vault.decrypt(
              deserializeEncryptedPayload(raceWinner.encryptedPrivateKey),
              `oauth_signing_key:${raceWinner.kid}`,
            );
            const parsedJwk = JSON.parse(decrypted) as JWK;
            const privateKey = await importJWK(parsedJwk, raceWinner.algorithm);
            return {
              kid: raceWinner.kid,
              alg: raceWinner.algorithm as "RS256" | "ES256",
              privateKey,
            };
          }
          const created = await tx.oAuthSigningKey.create({
            data: {
              kid: generated.kid,
              algorithm: generated.alg,
              publicJwk: generated.publicJwk as unknown as Prisma.InputJsonValue,
              encryptedPrivateKey: generated.encryptedPrivateKey,
              keyVersion: config.CREDENTIAL_ENCRYPTION_KEY_VERSION,
              status: "ACTIVE",
              activatedAt: now,
            },
          });
          return {
            kid: created.kid,
            alg: generated.alg,
            privateKey: generated.privateKey,
          };
        });
        cachedActiveKey = lockedEntry;
        return cachedActiveKey;
      } finally {
        activeKeyPromise = null;
      }
    })();

    return activeKeyPromise;
  }

  async function loadVerificationKeySet(): Promise<JSONWebKeySet> {
    const db = requireDb();
    let rows = await db.oAuthSigningKey.findMany({
      where: { status: { in: ["ACTIVE", "VERIFY_ONLY"] } },
      orderBy: { createdAt: "desc" },
    });
    if (rows.length === 0) {
      await ensureActiveSigningKey();
      rows = await db.oAuthSigningKey.findMany({
        where: { status: { in: ["ACTIVE", "VERIFY_ONLY"] } },
        orderBy: { createdAt: "desc" },
      });
    }
    return {
      keys: rows.map((row) => row.publicJwk as unknown as JWK),
    };
  }

  async function signAccessToken(params: {
    userId: string;
    clientId: string;
    grantId: string;
    scopes: string[];
    resource: string;
  }): Promise<{ accessToken: string; expiresAtSeconds: number }> {
    const activeKey = await ensureActiveSigningKey();
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expiresAtSeconds = nowSeconds + config.OAUTH_ACCESS_TOKEN_TTL_SECONDS;
    const accessToken = await new SignJWT({
      scope: params.scopes.join(" "),
      client_id: params.clientId,
      grant_id: params.grantId,
    })
      .setProtectedHeader({ alg: activeKey.alg, typ: "JWT", kid: activeKey.kid })
      .setIssuer(config.effectiveIssuerUrl)
      .setAudience(params.resource)
      .setSubject(params.userId)
      .setJti(randomUUID())
      .setIssuedAt(nowSeconds)
      .setExpirationTime(expiresAtSeconds)
      .sign(activeKey.privateKey);

    return { accessToken, expiresAtSeconds };
  }

  const tokenVerifier: OAuthTokenVerifier = {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      const db = requireDb();
      let payload;
      try {
        const jwks = await loadVerificationKeySet();
        if (jwks.keys.length === 0) {
          throw new Error("No verification keys");
        }
        const localJwks = createLocalJWKSet(jwks);
        const verified = await jwtVerify(token, localJwks, {
          issuer: config.effectiveIssuerUrl,
          audience: config.effectiveMcpResourceUrl,
          algorithms: [...ALLOWED_ASYMMETRIC_ALGS],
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

  async function resolveClient(clientId: string) {
    const db = requireDb();
    const existing = await db.oAuthClient.findUnique({ where: { clientId } });
    if (existing) {
      return existing;
    }

    if (!clientId.startsWith("https://")) {
      return null;
    }

    let cimdUrl: URL;
    try {
      cimdUrl = new URL(clientId);
    } catch {
      return null;
    }

    if (
      cimdUrl.protocol !== "https:" ||
      isPrivateOrLoopbackHost(cimdUrl.hostname) ||
      cimdUrl.username !== "" ||
      cimdUrl.password !== ""
    ) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "CIMD client_id URL must be a public HTTPS endpoint",
      });
    }

    let rawDoc: unknown;
    try {
      const response = await fetchImpl(cimdUrl.toString(), {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      rawDoc = await response.json();
    } catch {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Failed to fetch Client ID Metadata Document",
      });
    }

    if (typeof rawDoc !== "object" || rawDoc === null) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "Invalid Client ID Metadata Document",
      });
    }

    const doc = rawDoc as Record<string, unknown>;
    if (
      doc["client_id"] !== clientId ||
      typeof doc["client_name"] !== "string" ||
      doc["client_name"].trim().length === 0 ||
      !Array.isArray(doc["redirect_uris"]) ||
      doc["redirect_uris"].length === 0 ||
      !doc["redirect_uris"].every((u): u is string => typeof u === "string")
    ) {
      throw new AppError({
        statusCode: 400,
        code: "VALIDATION_ERROR",
        message: "CIMD metadata document missing required fields or client_id mismatch",
      });
    }

    for (const uri of doc["redirect_uris"]) {
      validateRedirectUri(uri);
    }

    return db.oAuthClient.upsert({
      where: { clientId },
      update: {
        clientName: doc["client_name"].trim().slice(0, 200),
        redirectUris: doc["redirect_uris"],
      },
      create: {
        clientId,
        clientName: doc["client_name"].trim().slice(0, 200),
        redirectUris: doc["redirect_uris"],
        grantTypes: ["authorization_code", "refresh_token"],
        tokenEndpointAuthMethod:
          typeof doc["token_endpoint_auth_method"] === "string"
            ? doc["token_endpoint_auth_method"]
            : "none",
      },
    });
  }

  return {
    tokenVerifier,

    getSupportedScopes(): readonly string[] {
      return [...ALLOWED_MCP_SCOPES];
    },

    async getJwks(): Promise<JSONWebKeySet> {
      return loadVerificationKeySet();
    },

    async rotateSigningKey(options?: { retireVerifyOnly?: boolean; retireKids?: string[] }) {
      const db = requireDb();
      const generated = await generateEncryptedSigningKey(config.OAUTH_SIGNING_ALG);
      const now = new Date();

      const previousRotatedCount = await db.$transaction(async (tx) => {
        if (options?.retireVerifyOnly) {
          await tx.oAuthSigningKey.updateMany({
            where: { status: "VERIFY_ONLY" },
            data: { status: "RETIRED", expiresAt: now },
          });
        } else if (options?.retireKids && options.retireKids.length > 0) {
          await tx.oAuthSigningKey.updateMany({
            where: { kid: { in: options.retireKids }, status: { not: "RETIRED" } },
            data: { status: "RETIRED", expiresAt: now },
          });
        }
        const demoted = await tx.oAuthSigningKey.updateMany({
          where: { status: "ACTIVE" },
          data: { status: "VERIFY_ONLY", rotatedAt: now },
        });
        await tx.oAuthSigningKey.create({
          data: {
            kid: generated.kid,
            algorithm: generated.alg,
            publicJwk: generated.publicJwk as unknown as Prisma.InputJsonValue,
            encryptedPrivateKey: generated.encryptedPrivateKey,
            keyVersion: config.CREDENTIAL_ENCRYPTION_KEY_VERSION,
            status: "ACTIVE",
            activatedAt: now,
          },
        });
        return demoted.count;
      });

      cachedActiveKey = {
        kid: generated.kid,
        alg: generated.alg,
        privateKey: generated.privateKey,
      };

      await audit.record({
        eventType: "OAUTH_SIGNING_KEY_ROTATED",
        actorType: "SYSTEM",
        targetResourceType: "oauth_signing_key",
        targetResourceId: generated.kid,
        outcome: "SUCCESS",
        metadata: { algorithm: generated.alg, previousRotatedCount },
      });

      return {
        kid: generated.kid,
        algorithm: generated.alg,
        previousRotatedCount,
      };
    },

    async validateAuthorizeRequest(input: {
      clientId: string;
      redirectUri: string;
      resource: string;
      scopes: string[];
      codeChallengeMethod: string;
    }): Promise<{ clientName: string; grantedScopes: string[] }> {
      requireDb();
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
      const client = await resolveClient(input.clientId);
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
      requireDb();
      for (const uri of input.redirectUris) {
        validateRedirectUri(uri);
      }

      const db = requireDb();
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
        expires_in: config.OAUTH_ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: rawRefresh,
        scope: grant.scopes.join(" "),
      };
    },

    async rotateRefreshToken(input: { refreshToken: string; clientId: string; resource?: string }) {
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
        tokenRecord.grant.clientId !== input.clientId ||
        (input.resource && input.resource !== tokenRecord.grant.resource)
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
        expires_in: config.OAUTH_ACCESS_TOKEN_TTL_SECONDS,
        refresh_token: nextRefresh,
        scope: tokenRecord.grant.scopes.join(" "),
      };
    },

    async revokeToken(input: {
      token: string;
      clientId: string;
      tokenTypeHint?: "refresh_token" | "access_token";
      correlationId?: string;
    }): Promise<void> {
      const db = requireDb();
      const now = new Date();

      if (input.tokenTypeHint !== "access_token") {
        const refreshRecord = await db.refreshToken.findUnique({
          where: { tokenHash: hashOpaqueToken(input.token) },
          include: { grant: true },
        });
        if (refreshRecord && refreshRecord.grant.clientId === input.clientId) {
          await db.$transaction([
            db.authorizationGrant.updateMany({
              where: { id: refreshRecord.grantId, revokedAt: null },
              data: { revokedAt: now },
            }),
            db.refreshToken.updateMany({
              where: { grantId: refreshRecord.grantId, revokedAt: null },
              data: { revokedAt: now },
            }),
          ]);
          await audit.record({
            userId: refreshRecord.grant.userId,
            eventType: "AI_CLIENT_ACCESS_REVOKED",
            actorType: "USER",
            targetResourceType: "authorization_grant",
            targetResourceId: refreshRecord.grantId,
            ...(input.correlationId ? { correlationId: input.correlationId } : {}),
            outcome: "SUCCESS",
            metadata: { via: "rfc7009_refresh_token" },
          });
          return;
        }
      }

      if (input.tokenTypeHint !== "refresh_token") {
        try {
          const jwks = await loadVerificationKeySet();
          if (jwks.keys.length > 0) {
            const verified = await jwtVerify(input.token, createLocalJWKSet(jwks), {
              issuer: config.effectiveIssuerUrl,
              audience: config.effectiveMcpResourceUrl,
              algorithms: [...ALLOWED_ASYMMETRIC_ALGS],
            });
            const grantId =
              typeof verified.payload["grant_id"] === "string"
                ? verified.payload["grant_id"]
                : null;
            const clientId =
              typeof verified.payload["client_id"] === "string"
                ? verified.payload["client_id"]
                : null;
            const userId = verified.payload.sub ?? null;
            if (grantId && userId && clientId === input.clientId) {
              const grant = await db.authorizationGrant.findFirst({
                where: { id: grantId, userId, clientId },
              });
              if (grant) {
                await db.$transaction([
                  db.authorizationGrant.updateMany({
                    where: { id: grant.id, revokedAt: null },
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
                  ...(input.correlationId ? { correlationId: input.correlationId } : {}),
                  outcome: "SUCCESS",
                  metadata: { via: "rfc7009_access_token" },
                });
              }
            }
          }
        } catch {
          // RFC 7009: invalid or expired tokens do not cause an error response.
        }
      }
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
