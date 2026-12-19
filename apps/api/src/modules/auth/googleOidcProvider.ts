import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "../../core/errors.js";

export interface GoogleIdentityClaims {
  sub: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

export interface GoogleOidcProvider {
  readonly isConfigured: boolean;
  buildAuthorizationUrl(params: { state: string; nonce: string; codeChallenge: string }): string;
  exchangeCodeAndVerifyIdToken(params: {
    code: string;
    codeVerifier: string;
    expectedNonce: string;
  }): Promise<GoogleIdentityClaims>;
}

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_URI = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ALLOWED_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const GOOGLE_IDENTITY_SCOPES = "openid email profile";

export function createGoogleOidcProvider(
  config: AppConfig,
  options?: { fetchImpl?: typeof fetch },
): GoogleOidcProvider {
  const fetchFn = options?.fetchImpl ?? fetch;
  const jwks = createRemoteJWKSet(new URL(GOOGLE_JWKS_URI));

  function ensureConfigured(): { clientId: string; clientSecret: string; redirectUri: string } {
    if (!config.googleConfigured || !config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
      throw new AppError({
        statusCode: 503,
        code: "CONFIGURATION_UNAVAILABLE",
        message: "Google Sign-In is not configured on this server.",
      });
    }
    return {
      clientId: config.GOOGLE_CLIENT_ID,
      clientSecret: config.GOOGLE_CLIENT_SECRET,
      redirectUri: config.effectiveGoogleRedirectUri,
    };
  }

  return {
    get isConfigured(): boolean {
      return config.googleConfigured;
    },

    buildAuthorizationUrl(params): string {
      const { clientId, redirectUri } = ensureConfigured();
      const url = new URL(GOOGLE_AUTH_ENDPOINT);
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("scope", GOOGLE_IDENTITY_SCOPES);
      url.searchParams.set("state", params.state);
      url.searchParams.set("nonce", params.nonce);
      url.searchParams.set("code_challenge", params.codeChallenge);
      url.searchParams.set("code_challenge_method", "S256");
      url.searchParams.set("prompt", "select_account");
      return url.toString();
    },

    async exchangeCodeAndVerifyIdToken(params): Promise<GoogleIdentityClaims> {
      const { clientId, clientSecret, redirectUri } = ensureConfigured();
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        code: params.code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code_verifier: params.codeVerifier,
      });

      const tokenRes = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
        signal: AbortSignal.timeout(10_000),
      });

      if (!tokenRes.ok) {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: "Google OAuth token exchange failed.",
        });
      }

      const tokenJson = (await tokenRes.json()) as { id_token?: string };
      if (!tokenJson.id_token || typeof tokenJson.id_token !== "string") {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Google OAuth response did not include an id_token.",
        });
      }

      let payload: Record<string, unknown>;
      try {
        const verified = await jwtVerify(tokenJson.id_token, jwks, {
          issuer: GOOGLE_ALLOWED_ISSUERS,
          audience: clientId,
        });
        payload = verified.payload as Record<string, unknown>;
      } catch {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Google ID token signature or claims validation failed.",
        });
      }

      if (payload["nonce"] !== params.expectedNonce) {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Google ID token nonce mismatch.",
        });
      }

      const sub = typeof payload["sub"] === "string" ? payload["sub"].trim() : "";
      const email =
        typeof payload["email"] === "string" ? payload["email"].trim().toLowerCase() : "";
      const emailVerified = payload["email_verified"] === true;
      const name =
        typeof payload["name"] === "string" && payload["name"].trim().length > 0
          ? payload["name"].trim().slice(0, 120)
          : email.split("@")[0] || "Google User";

      if (!sub || !email) {
        throw new AppError({
          statusCode: 401,
          code: "UNAUTHORIZED",
          message: "Google ID token missing required sub or email claim.",
        });
      }

      if (!emailVerified) {
        throw new AppError({
          statusCode: 403,
          code: "FORBIDDEN",
          message: "Google account email is not verified.",
        });
      }

      return {
        sub,
        email,
        emailVerified,
        displayName: name,
      };
    },
  };
}
