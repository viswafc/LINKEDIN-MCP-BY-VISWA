import {
  AuthSessionResponseSchema,
  LinkedAccountPermissionsSchema,
  LinkedAccountSummarySchema,
  UserProfileSchema,
  type AuthSessionResponse,
  type LinkedAccountPermissions,
  type LinkedAccountSummary,
  type PublishingAuthorizationMode,
  type UserProfile,
} from "@linkedin-mcp/shared";
import { z } from "zod";

export interface OAuthGrantSummary {
  id: string;
  clientId: string;
  clientName: string;
  scopes: string[];
  resource: string;
  createdAt: string;
}

const GrantsResponseSchema = z.object({
  grants: z.array(
    z.object({
      id: z.string().uuid(),
      clientId: z.string(),
      clientName: z.string(),
      scopes: z.array(z.string()),
      resource: z.string(),
      createdAt: z.string(),
    }),
  ),
});

async function readErrorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    return body.error?.message ?? `Request failed with HTTP ${res.status}`;
  } catch {
    return `Request failed with HTTP ${res.status}`;
  }
}

export async function registerUser(input: {
  email: string;
  password: string;
  displayName: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch("/api/v1/auth/register", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return AuthSessionResponseSchema.parse(await res.json());
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<AuthSessionResponse> {
  const res = await fetch("/api/v1/auth/login", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return AuthSessionResponseSchema.parse(await res.json());
}

export async function fetchCurrentUser(): Promise<AuthSessionResponse | null> {
  const res = await fetch("/api/v1/auth/me?refreshCsrf=1", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return AuthSessionResponseSchema.parse(await res.json());
}

export async function logoutUser(csrfToken: string, allSessions = false): Promise<void> {
  const res = await fetch(allSessions ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout", {
    method: "POST",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
}

export async function listLinkedInAccounts(): Promise<LinkedAccountSummary[]> {
  const res = await fetch("/api/v1/linkedin/accounts", { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { accounts: unknown };
  return z.array(LinkedAccountSummarySchema).parse(json.accounts);
}

export async function initiateLinkedInConnect(
  csrfToken: string,
): Promise<{ authorizeUrl: string; expiresAt: string }> {
  const res = await fetch("/api/v1/linkedin/connect", {
    method: "POST",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return z
    .object({ authorizeUrl: z.string().url(), expiresAt: z.string() })
    .parse(await res.json());
}

export function getGoogleAuthStartUrl(mode: "signin" | "link" = "signin"): string {
  return `/api/v1/auth/google/start?mode=${mode}`;
}

export async function unlinkGoogleAccount(csrfToken: string): Promise<UserProfile> {
  const res = await fetch("/api/v1/auth/google/link", {
    method: "DELETE",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return z.object({ user: UserProfileSchema }).parse(await res.json()).user;
}

export async function fetchAccountPermissions(
  accountId: string,
): Promise<LinkedAccountPermissions> {
  const res = await fetch(`/api/v1/linkedin/accounts/${accountId}/permissions`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  const json = (await res.json()) as { permissions: unknown };
  return LinkedAccountPermissionsSchema.parse(json.permissions);
}

export async function updateLinkedInPublishingPolicy(
  accountId: string,
  publishingMode: PublishingAuthorizationMode,
  csrfToken: string,
): Promise<LinkedAccountSummary> {
  const res = await fetch(`/api/v1/linkedin/accounts/${accountId}/publishing-policy`, {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify({ publishingMode }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return z.object({ account: LinkedAccountSummarySchema }).parse(await res.json()).account;
}

export async function disconnectLinkedInAccount(
  accountId: string,
  csrfToken: string,
): Promise<{ notice: string }> {
  const res = await fetch(`/api/v1/linkedin/accounts/${accountId}`, {
    method: "DELETE",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return z.object({ notice: z.string() }).parse(await res.json());
}

export async function listOAuthGrants(): Promise<OAuthGrantSummary[]> {
  const res = await fetch("/api/v1/oauth/grants", { credentials: "include" });
  if (!res.ok) throw new Error(await readErrorMessage(res));
  return GrantsResponseSchema.parse(await res.json()).grants;
}

export async function revokeOAuthGrant(grantId: string, csrfToken: string): Promise<void> {
  const res = await fetch(`/api/v1/oauth/grants/${grantId}`, {
    method: "DELETE",
    credentials: "include",
    headers: { "x-csrf-token": csrfToken },
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
}

export async function deleteUserAccount(password: string, csrfToken: string): Promise<void> {
  const res = await fetch("/api/v1/auth/account", {
    method: "DELETE",
    credentials: "include",
    headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await readErrorMessage(res));
}
