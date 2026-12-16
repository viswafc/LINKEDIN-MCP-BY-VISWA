import { mcpAuthMetadataRouter } from "@modelcontextprotocol/express";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";
import { requireCsrf, requireSession, SESSION_COOKIE_NAME } from "../../middleware/requireAuth.js";
import { hashOpaqueToken, timingSafeEqualStrings } from "../../security/cryptoTokens.js";
import type { AuthService } from "../auth/auth.service.js";
import type { OAuth21Service } from "./oauth21.service.js";

const RegisterClientSchema = z.object({
  client_name: z.string().trim().min(1).max(200),
  redirect_uris: z.array(z.string().url()).min(1).max(10),
  token_endpoint_auth_method: z.string().optional(),
});

const AuthorizeSchema = z.object({
  client_id: z.string().min(1),
  redirect_uri: z.string().url(),
  resource: z.string().url(),
  scope: z.string().min(1),
  code_challenge: z.string().min(43).max(256),
  code_challenge_method: z.literal("S256"),
  state: z.string().optional(),
});

const TokenRequestSchema = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    code: z.string().min(1),
    client_id: z.string().min(1),
    redirect_uri: z.string().url(),
    code_verifier: z.string().min(43).max(128),
    resource: z.string().url().optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: z.string().min(1),
    client_id: z.string().min(1),
    resource: z.string().url().optional(),
  }),
]);

const RevokeTokenSchema = z.object({
  token: z.string().min(1),
  client_id: z.string().min(1),
  token_type_hint: z.enum(["refresh_token", "access_token"]).optional(),
});

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createOAuth21Router(
  oauth21Service: OAuth21Service,
  authService: AuthService,
  config: AppConfig,
): Router {
  const router = Router();
  const issuer = config.effectiveIssuerUrl.replace(/\/$/, "");
  const supportedScopes = [...oauth21Service.getSupportedScopes()];

  const dcrLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: config.NODE_ENV === "test" ? 100 : 20,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const tokenLimiter = rateLimit({
    windowMs: 15 * 60_000,
    max: config.NODE_ENV === "test" ? 200 : 60,
    standardHeaders: true,
    legacyHeaders: false,
  });

  router.use(
    mcpAuthMetadataRouter({
      oauthMetadata: {
        issuer,
        authorization_endpoint: `${issuer}/oauth/authorize`,
        token_endpoint: `${issuer}/oauth/token`,
        registration_endpoint: `${issuer}/oauth/register`,
        revocation_endpoint: `${issuer}/oauth/revoke`,
        jwks_uri: `${issuer}/.well-known/jwks.json`,
        client_id_metadata_document_supported: true,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
        revocation_endpoint_auth_methods_supported: ["none"],
        scopes_supported: supportedScopes,
      },
      resourceServerUrl: new URL(config.effectiveMcpResourceUrl),
      scopesSupported: supportedScopes,
      resourceName: "LINKEDIN MCP BY VISWA",
    }),
  );

  router.get("/.well-known/jwks.json", async (_req: Request, res: Response) => {
    const jwks = await oauth21Service.getJwks();
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(200).json(jwks);
  });

  router.post("/oauth/register", dcrLimiter, async (req: Request, res: Response) => {
    const parsed = RegisterClientSchema.parse(req.body);
    const registered = await oauth21Service.registerClient({
      clientName: parsed.client_name,
      redirectUris: parsed.redirect_uris,
      ...(parsed.token_endpoint_auth_method
        ? { tokenEndpointAuthMethod: parsed.token_endpoint_auth_method }
        : {}),
    });
    res.status(201).json(registered);
  });

  router.get("/oauth/authorize", async (req: Request, res: Response) => {
    const parsed = AuthorizeSchema.parse(req.query);
    const scopes = parsed.scope.split(/\s+/).filter(Boolean);
    const validated = await oauth21Service.validateAuthorizeRequest({
      clientId: parsed.client_id,
      redirectUri: parsed.redirect_uri,
      resource: parsed.resource,
      scopes,
      codeChallengeMethod: parsed.code_challenge_method,
    });

    const sessionToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const session = sessionToken ? await authService.authenticateSession(sessionToken) : null;
    if (!session) {
      if (req.accepts(["json", "html"]) === "html") {
        const returnTo = encodeURIComponent(req.originalUrl);
        res.redirect(302, `${config.WEB_BASE_URL.replace(/\/$/, "")}/auth?returnTo=${returnTo}`);
        return;
      }
      throw new AppError({
        statusCode: 401,
        code: "UNAUTHORIZED",
        message: "Authentication required",
      });
    }

    const csrfToken = await authService.refreshSessionCsrf(session.sessionId);

    if (req.accepts(["json", "html"]) === "json") {
      res.status(200).json({
        consentRequired: true,
        clientName: validated.clientName,
        scopes: validated.grantedScopes,
        resource: parsed.resource,
        csrfToken,
      });
      return;
    }

    const denyUrl = new URL(parsed.redirect_uri);
    denyUrl.searchParams.set("error", "access_denied");
    if (parsed.state) {
      denyUrl.searchParams.set("state", parsed.state);
    }

    res
      .status(200)
      .type("html")
      .send(
        `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Authorize AI Client — LINKEDIN MCP BY VISWA</title><style>body{font-family:system-ui,sans-serif;max-width:520px;margin:3rem auto;padding:1.5rem;border:1px solid #cbd5e1;border-radius:12px}button{background:#0f172a;color:#fff;border:0;padding:.65rem 1.25rem;border-radius:8px;cursor:pointer;font-weight:600}a{margin-left:1rem;color:#dc2626}</style></head><body><h1>Authorize ${escapeHtml(validated.clientName)}</h1><p><strong>Resource:</strong> ${escapeHtml(parsed.resource)}</p><p><strong>Requested Scopes:</strong> ${escapeHtml(validated.grantedScopes.join(", "))}</p><form method="POST" action="/oauth/authorize"><input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}"><input type="hidden" name="client_id" value="${escapeHtml(parsed.client_id)}"><input type="hidden" name="redirect_uri" value="${escapeHtml(parsed.redirect_uri)}"><input type="hidden" name="resource" value="${escapeHtml(parsed.resource)}"><input type="hidden" name="scope" value="${escapeHtml(parsed.scope)}"><input type="hidden" name="code_challenge" value="${escapeHtml(parsed.code_challenge)}"><input type="hidden" name="code_challenge_method" value="${escapeHtml(parsed.code_challenge_method)}">${parsed.state ? `<input type="hidden" name="state" value="${escapeHtml(parsed.state)}">` : ""}<button type="submit">Approve Access</button><a href="${escapeHtml(denyUrl.toString())}">Deny</a></form></body></html>`,
      );
  });

  router.post(
    "/oauth/authorize",
    requireSession(authService),
    async (req: Request, res: Response) => {
      const isFormSubmit =
        req.is("application/x-www-form-urlencoded") === "application/x-www-form-urlencoded";
      const headerCsrf = req.header("x-csrf-token")?.trim();
      const bodyCsrf =
        isFormSubmit && typeof req.body?._csrf === "string" ? req.body._csrf.trim() : undefined;
      const providedCsrf = headerCsrf ?? bodyCsrf;

      if (!providedCsrf) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Missing CSRF token",
        });
      }
      if (!timingSafeEqualStrings(hashOpaqueToken(providedCsrf), req.authSession!.csrfTokenHash)) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Invalid CSRF token",
        });
      }

      const parsed = AuthorizeSchema.parse(req.body);
      const scopes = parsed.scope.split(/\s+/).filter(Boolean);
      const result = await oauth21Service.createAuthorizationCode({
        userId: req.authSession!.userId,
        clientId: parsed.client_id,
        redirectUri: parsed.redirect_uri,
        resource: parsed.resource,
        scopes,
        codeChallenge: parsed.code_challenge,
        codeChallengeMethod: parsed.code_challenge_method,
        ...(req.correlationId ? { correlationId: req.correlationId } : {}),
      });

      if (isFormSubmit) {
        const callbackUrl = new URL(parsed.redirect_uri);
        callbackUrl.searchParams.set("code", result.code);
        if (parsed.state) {
          callbackUrl.searchParams.set("state", parsed.state);
        }
        res.redirect(302, callbackUrl.toString());
        return;
      }

      res.status(200).json({
        code: result.code,
        expiresAt: result.expiresAt,
        ...(parsed.state ? { state: parsed.state } : {}),
      });
    },
  );

  router.post("/oauth/token", tokenLimiter, async (req: Request, res: Response) => {
    const parsed = TokenRequestSchema.parse(req.body);
    if (parsed.grant_type === "authorization_code") {
      const tokenRes = await oauth21Service.exchangeAuthorizationCode({
        code: parsed.code,
        clientId: parsed.client_id,
        redirectUri: parsed.redirect_uri,
        codeVerifier: parsed.code_verifier,
        ...(parsed.resource ? { resource: parsed.resource } : {}),
      });
      res.status(200).json(tokenRes);
      return;
    }

    const rotated = await oauth21Service.rotateRefreshToken({
      refreshToken: parsed.refresh_token,
      clientId: parsed.client_id,
      ...(parsed.resource ? { resource: parsed.resource } : {}),
    });
    res.status(200).json(rotated);
  });

  router.post("/oauth/revoke", tokenLimiter, async (req: Request, res: Response) => {
    const parsed = RevokeTokenSchema.parse(req.body);
    await oauth21Service.revokeToken({
      token: parsed.token,
      clientId: parsed.client_id,
      ...(parsed.token_type_hint ? { tokenTypeHint: parsed.token_type_hint } : {}),
      ...(req.correlationId ? { correlationId: req.correlationId } : {}),
    });
    res.status(200).json({ status: "revoked" });
  });

  router.get(
    "/api/v1/oauth/grants",
    requireSession(authService),
    async (req: Request, res: Response) => {
      const grants = await oauth21Service.listUserGrants(req.authSession!.userId);
      res.status(200).json({
        grants: grants.map((g) => ({
          id: g.id,
          clientId: g.clientId,
          clientName: g.client.clientName,
          scopes: g.scopes,
          resource: g.resource,
          createdAt: g.createdAt.toISOString(),
        })),
      });
    },
  );

  router.delete(
    "/api/v1/oauth/grants/:grantId",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
      const { grantId } = z.object({ grantId: z.string().uuid() }).parse(req.params);
      await oauth21Service.revokeGrant(req.authSession!.userId, grantId, req.correlationId);
      res.status(200).json({ status: "revoked" });
    },
  );

  return router;
}
