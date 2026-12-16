import { mcpAuthMetadataRouter } from "@modelcontextprotocol/express";
import { Router, type Request, type Response } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AppConfig } from "../../config/env.js";
import { requireCsrf, requireSession } from "../../middleware/requireAuth.js";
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

  router.get(
    "/oauth/authorize",
    requireSession(authService),
    async (req: Request, res: Response) => {
      const parsed = AuthorizeSchema.parse(req.query);
      const scopes = parsed.scope.split(/\s+/).filter(Boolean);
      const validated = await oauth21Service.validateAuthorizeRequest({
        clientId: parsed.client_id,
        redirectUri: parsed.redirect_uri,
        resource: parsed.resource,
        scopes,
        codeChallengeMethod: parsed.code_challenge_method,
      });

      const csrfToken = await authService.refreshSessionCsrf(req.authSession!.sessionId);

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

      res
        .status(200)
        .type("html")
        .send(
          `<!doctype html><html><head><meta charset="utf-8"><title>Authorize AI Client</title></head><body><h1>Authorize ${escapeHtml(validated.clientName)}</h1><p>Scopes: ${escapeHtml(validated.grantedScopes.join(", "))}</p><p>Resource: ${escapeHtml(parsed.resource)}</p><p>Submit an authenticated POST /oauth/authorize request with CSRF token to grant access.</p></body></html>`,
        );
    },
  );

  router.post(
    "/oauth/authorize",
    requireSession(authService),
    requireCsrf,
    async (req: Request, res: Response) => {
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
