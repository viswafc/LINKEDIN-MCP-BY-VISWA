import { useEffect, useState } from "react";
import type { AuthSessionResponse } from "@linkedin-mcp/shared";
import { AppLayout } from "./layouts/AppLayout.js";
import { AccountPage } from "./pages/AccountPage.js";
import { AuthPage } from "./pages/AuthPage.js";
import { LandingPage } from "./pages/LandingPage.js";
import { PublishingPage } from "./pages/PublishingPage.js";
import { fetchCurrentUser } from "./services/authApi.js";
import { fetchBackendStatus } from "./services/systemApi.js";

export function App() {
  const [view, setView] = useState<"overview" | "account" | "publishing">(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("linkedin") === "connected") return "account";
    if (params.get("tab") === "publishing") return "publishing";
    return "overview";
  });
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBackendStatus(controller.signal)
      .then((res) =>
        setOauthConfigured(res.systemInfo.capabilities.linkedinIntegration.oauthConfigured),
      )
      .catch(() => setOauthConfigured(false));

    void fetchCurrentUser()
      .then((restored) => {
        if (!restored) return;
        setSession(restored);
        const params = new URLSearchParams(window.location.search);
        if (params.get("linkedin") === "connected") {
          setView("account");
          window.history.replaceState({}, "", window.location.pathname);
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, []);

  return (
    <AppLayout>
      <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setView("overview")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              view === "overview" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            System Overview
          </button>
          <button
            type="button"
            onClick={() => setView("account")}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              view === "account" ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {session ? "Account & Connections" : "Sign In / Register"}
          </button>
          {session && (
            <button
              type="button"
              onClick={() => setView("publishing")}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                view === "publishing"
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Drafts &amp; Publishing
            </button>
          )}
        </div>
        {session && (
          <span className="text-xs text-slate-600">Signed in as {session.user.email}</span>
        )}
      </div>

      {view === "overview" ? (
        <LandingPage />
      ) : view === "publishing" && session ? (
        <PublishingPage csrfToken={session.csrfToken} />
      ) : session ? (
        <AccountPage
          user={session.user}
          csrfToken={session.csrfToken}
          oauthConfigured={oauthConfigured}
          onLoggedOut={() => {
            setSession(null);
            setView("overview");
          }}
        />
      ) : (
        <AuthPage
          onAuthenticated={(nextSession) => {
            setSession(nextSession);
          }}
        />
      )}
    </AppLayout>
  );
}
