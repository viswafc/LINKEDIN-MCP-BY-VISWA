import { useCallback, useEffect, useState } from "react";
import type {
  LinkedAccountSummary,
  PublishingAuthorizationMode,
  UserProfile,
} from "@linkedin-mcp/shared";
import { StatusBadge } from "../components/StatusBadge.js";
import {
  deleteUserAccount,
  disconnectLinkedInAccount,
  getGoogleAuthStartUrl,
  initiateLinkedInConnect,
  listLinkedInAccounts,
  listOAuthGrants,
  logoutUser,
  revokeOAuthGrant,
  unlinkGoogleAccount,
  updateLinkedInPublishingPolicy,
  type OAuthGrantSummary,
} from "../services/authApi.js";

interface AccountPageProps {
  user: UserProfile;
  csrfToken: string;
  oauthConfigured: boolean;
  onLoggedOut: () => void;
}

export function AccountPage({ user, csrfToken, oauthConfigured, onLoggedOut }: AccountPageProps) {
  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [grants, setGrants] = useState<OAuthGrantSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [googleLinked, setGoogleLinked] = useState(Boolean(user.googleLinked));

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accts, grantList] = await Promise.all([listLinkedInAccounts(), listOAuthGrants()]);
      setAccounts(accts);
      setGrants(grantList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load account data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleConnectLinkedIn() {
    setError(null);
    setNotice(null);
    try {
      const res = await initiateLinkedInConnect(csrfToken);
      window.location.assign(res.authorizeUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to initiate LinkedIn OAuth");
    }
  }

  async function handlePolicyChange(
    accountId: string,
    publishingMode: PublishingAuthorizationMode,
  ) {
    setError(null);
    setNotice(null);
    try {
      await updateLinkedInPublishingPolicy(accountId, publishingMode, csrfToken);
      setNotice(`Publishing authorization mode updated to ${publishingMode}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update publishing policy");
    }
  }

  async function handleDisconnect(accountId: string) {
    setError(null);
    try {
      const res = await disconnectLinkedInAccount(accountId, csrfToken);
      setNotice(res.notice);
      setConfirmDisconnectId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to disconnect account");
    }
  }

  async function handleRevokeGrant(grantId: string) {
    setError(null);
    try {
      await revokeOAuthGrant(grantId, csrfToken);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke grant");
    }
  }

  async function handleLogout(all: boolean) {
    await logoutUser(csrfToken, all);
    onLoggedOut();
  }

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Google Sign-In</h2>
            <p className="text-sm text-slate-600">
              Link Google OIDC (`openid email profile`) for passwordless sign-in without email
              verification dependencies. Separate from LinkedIn authorization.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              tone={googleLinked ? "success" : "neutral"}
              label={googleLinked ? "Google Linked" : "Not Linked"}
            />
            {!googleLinked ? (
              <a
                href={getGoogleAuthStartUrl("link")}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Link Google Account
              </a>
            ) : (
              user.hasPassword !== false && (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await unlinkGoogleAccount(csrfToken);
                      setGoogleLinked(false);
                      setNotice("Google Sign-In unlinked from this account.");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Failed to unlink Google");
                    }
                  }}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Unlink Google
                </button>
              )
            )}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">{user.displayName}</h1>
            <p className="text-sm text-slate-600">{user.email}</p>
            <div className="mt-2 flex gap-2">
              <StatusBadge
                tone={user.emailVerified ? "success" : "warning"}
                label={user.emailVerified ? "Email Verified" : "Email Unverified"}
              />
              <StatusBadge tone="neutral" label={`Account: ${user.status}`} />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleLogout(false)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600"
            >
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => void handleLogout(true)}
              className="rounded-md border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50"
            >
              Sign Out All Sessions
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900"
        >
          {notice}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Google Sign-In</h2>
            <p className="text-sm text-slate-600">
              Link Google OIDC (`openid email profile`) for passwordless sign-in without email
              verification dependencies. Separate from LinkedIn authorization.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              tone={googleLinked ? "success" : "neutral"}
              label={googleLinked ? "Google Linked" : "Not Linked"}
            />
            {!googleLinked ? (
              <a
                href={getGoogleAuthStartUrl("link")}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Link Google Account
              </a>
            ) : (
              user.hasPassword !== false && (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await unlinkGoogleAccount(csrfToken);
                      setGoogleLinked(false);
                      setNotice("Google Sign-In unlinked from this account.");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Failed to unlink Google");
                    }
                  }}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Unlink Google
                </button>
              )
            )}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">LinkedIn Connection</h2>
            <p className="text-sm text-slate-600">
              Connect via official LinkedIn OAuth 2.0/OIDC. Tokens are encrypted server-side and
              never exposed to AI clients.
            </p>
          </div>
          {oauthConfigured ? (
            <button
              type="button"
              onClick={() => void handleConnectLinkedIn()}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Connect LinkedIn
            </button>
          ) : (
            <StatusBadge tone="warning" label="Configuration Unavailable" />
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Loading connected accounts...</p>
        ) : accounts.length === 0 ? (
          <p className="mt-4 text-sm text-slate-600">No LinkedIn account connected.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200">
            {accounts.map((acct) => (
              <li key={acct.id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900">
                      {acct.displayName ?? acct.providerSubject}
                    </p>
                    <p className="text-xs text-slate-500">
                      Scopes: {acct.grantedScopes.join(", ") || "None"}
                    </p>
                    {acct.tokenExpiresAt && (
                      <p className="text-xs text-slate-500">
                        Expires: {new Date(acct.tokenExpiresAt).toLocaleString()}
                      </p>
                    )}
                    {acct.status === "CONNECTED" && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <label
                          htmlFor={`policy-${acct.id}`}
                          className="text-xs font-medium text-slate-700"
                        >
                          AI Publishing Mode:
                        </label>
                        <select
                          id={`policy-${acct.id}`}
                          value={acct.publishingMode}
                          onChange={(e) =>
                            void handlePolicyChange(
                              acct.id,
                              e.target.value as PublishingAuthorizationMode,
                            )
                          }
                          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900"
                        >
                          <option value="REVIEW">Review Mode (Human Approval)</option>
                          <option value="DIRECT">
                            Direct Publishing Mode (AI Chat Can Publish)
                          </option>
                          <option value="DRAFT_ONLY">Draft-Only Mode (No Publishing)</option>
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={
                        acct.status === "CONNECTED"
                          ? "success"
                          : acct.status === "REAUTHORIZATION_REQUIRED" || acct.status === "EXPIRED"
                            ? "warning"
                            : "neutral"
                      }
                      label={acct.status}
                    />
                    {acct.status === "REAUTHORIZATION_REQUIRED" && oauthConfigured && (
                      <button
                        type="button"
                        onClick={() => void handleConnectLinkedIn()}
                        className="rounded-md border border-blue-600 px-2.5 py-1 text-xs font-medium text-blue-700"
                      >
                        Reauthorize
                      </button>
                    )}
                    {acct.status !== "DISCONNECTED" &&
                      (confirmDisconnectId === acct.id ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDisconnect(acct.id)}
                            className="rounded-md bg-rose-700 px-2.5 py-1 text-xs font-medium text-white"
                          >
                            Confirm Disconnect
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDisconnectId(null)}
                            className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnectId(acct.id)}
                          className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700"
                        >
                          Disconnect
                        </button>
                      ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Google Sign-In</h2>
            <p className="text-sm text-slate-600">
              Link Google OIDC (`openid email profile`) for passwordless sign-in without email
              verification dependencies. Separate from LinkedIn authorization.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge
              tone={googleLinked ? "success" : "neutral"}
              label={googleLinked ? "Google Linked" : "Not Linked"}
            />
            {!googleLinked ? (
              <a
                href={getGoogleAuthStartUrl("link")}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                Link Google Account
              </a>
            ) : (
              user.hasPassword !== false && (
                <button
                  type="button"
                  onClick={async () => {
                    setError(null);
                    try {
                      await unlinkGoogleAccount(csrfToken);
                      setGoogleLinked(false);
                      setNotice("Google Sign-In unlinked from this account.");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "Failed to unlink Google");
                    }
                  }}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Unlink Google
                </button>
              )
            )}
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">Authorized AI Clients</h2>
        {grants.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No active AI client OAuth 2.1 grants.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200">
            {grants.map((g) => (
              <li key={g.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{g.clientName}</p>
                  <p className="text-xs text-slate-500">Scopes: {g.scopes.join(", ")}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevokeGrant(g.id)}
                  className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700"
                >
                  Revoke Access
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-rose-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-rose-900">Data Deletion &amp; Retention</h2>
        <p className="mt-1 text-xs text-slate-600">
          Permanently remove your local account, sessions, drafts, media metadata, schedules, and
          encrypted LinkedIn credentials.
        </p>
        {!showDeleteAccount ? (
          <button
            type="button"
            onClick={() => setShowDeleteAccount(true)}
            className="mt-3 rounded-md border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-700"
          >
            Delete Local Account
          </button>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type={user.hasPassword === false ? "text" : "password"}
              aria-label="Confirm password to delete account"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder={
                user.hasPassword === false ? "Type DELETE to confirm" : "Enter password to confirm"
              }
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  await deleteUserAccount(deletePassword, csrfToken);
                  onLoggedOut();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Failed to delete account");
                }
              }}
              className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white"
            >
              Confirm Permanent Deletion
            </button>
            <button
              type="button"
              onClick={() => {
                setShowDeleteAccount(false);
                setDeletePassword("");
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-700"
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
