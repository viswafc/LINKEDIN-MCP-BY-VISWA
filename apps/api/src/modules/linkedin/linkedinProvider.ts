import { z } from "zod";
import { AppError } from "../../core/errors.js";

const LINKEDIN_AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization";
const LINKEDIN_TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken";
const LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo";
const PROVIDER_TIMEOUT_MS = 10_000;

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().int().positive(),
  scope: z.string().optional(),
  refresh_token: z.string().min(1).optional(),
  refresh_token_expires_in: z.number().int().positive().optional(),
  id_token: z.string().min(1).optional(),
});

const UserInfoResponseSchema = z.object({
  sub: z.string().min(1),
  name: z.string().optional(),
  given_name: z.string().optional(),
  family_name: z.string().optional(),
  email: z.string().email().optional(),
  picture: z.string().url().optional(),
});

export type LinkedInTokenResult = z.infer<typeof TokenResponseSchema>;
export type LinkedInUserInfo = z.infer<typeof UserInfoResponseSchema>;

export interface LinkedInProviderAdapter {
  buildAuthorizationUrl(params: {
    clientId: string;
    redirectUri: string;
    scopes: string[];
    state: string;
    nonce: string;
  }): string;
  exchangeAuthorizationCode(params: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    code: string;
  }): Promise<LinkedInTokenResult>;
  fetchUserInfo(accessToken: string): Promise<LinkedInUserInfo>;
}

export function createLinkedInProviderAdapter(
  fetchImpl: typeof fetch = fetch,
): LinkedInProviderAdapter {
  return {
    buildAuthorizationUrl(params): string {
      const url = new URL(LINKEDIN_AUTH_URL);
      url.searchParams.set("response_type", "code");
      url.searchParams.set("client_id", params.clientId);
      url.searchParams.set("redirect_uri", params.redirectUri);
      url.searchParams.set("scope", params.scopes.join(" "));
      url.searchParams.set("state", params.state);
      url.searchParams.set("nonce", params.nonce);
      return url.toString();
    },

    async exchangeAuthorizationCode(params): Promise<LinkedInTokenResult> {
      const body = new URLSearchParams({
        grant_type: "authorization_code",
        code: params.code,
        redirect_uri: params.redirectUri,
        client_id: params.clientId,
        client_secret: params.clientSecret,
      });

      let response: Response;
      try {
        response = await fetchImpl(LINKEDIN_TOKEN_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Accept: "application/json",
          },
          body: body.toString(),
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        });
      } catch {
        // Never blindly retry one-time authorization code exchanges on ambiguous failures.
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: "LinkedIn token exchange request failed",
        });
      }

      if (!response.ok) {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: `LinkedIn token exchange rejected with HTTP ${response.status}`,
        });
      }

      const json: unknown = await response.json();
      const parsed = TokenResponseSchema.safeParse(json);
      if (!parsed.success) {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: "LinkedIn token response failed schema validation",
        });
      }
      return parsed.data;
    },

    async fetchUserInfo(accessToken: string): Promise<LinkedInUserInfo> {
      let response: Response;
      try {
        response = await fetchImpl(LINKEDIN_USERINFO_URL, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
        });
      } catch {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: "LinkedIn userinfo request failed",
        });
      }

      if (!response.ok) {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: `LinkedIn userinfo rejected with HTTP ${response.status}`,
        });
      }

      const json: unknown = await response.json();
      const parsed = UserInfoResponseSchema.safeParse(json);
      if (!parsed.success) {
        throw new AppError({
          statusCode: 502,
          code: "PROVIDER_ERROR",
          message: "LinkedIn userinfo response failed schema validation",
        });
      }
      return parsed.data;
    },
  };
}
