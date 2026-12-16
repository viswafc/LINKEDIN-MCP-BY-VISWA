import { useEffect, useState } from "react";
import type { AuthSessionResponse } from "@linkedin-mcp/shared";
import { AppLayout } from "./layouts/AppLayout.js";
import { AccountPage } from "./pages/AccountPage.js";
import { AuthPage } from "./pages/AuthPage.js";
import { CalendarAndMediaPage } from "./pages/CalendarAndMediaPage.js";
import { IntegrationsPage } from "./pages/IntegrationsPage.js";
import { LandingPage } from "./pages/LandingPage.js";
import { PublishingPage } from "./pages/PublishingPage.js";
import { fetchCurrentUser } from "./services/authApi.js";
import { fetchBackendStatus } from "./services/systemApi.js";

type AppView = "overview" | "integrations" | "account" | "publishing" | "calendar";

export function App() {
  const [view, setView] = useState<AppView>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("linkedin") === "connected") return "account";
    if (params.get("tab") === "publishing") return "publishing";
    if (params.get("tab") === "calendar") return "calendar";
    if (params.get("tab") === "integrations") return "integrations";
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

  const navBtn = (active: boolean) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
      active
        ? "bg-slate-900 text-white dark:bg-blue-700"
        : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;

  return (
    <AppLayout>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setView("overview")}
            className={navBtn(view === "overview")}
          >
            System Overview
          </button>
          <button
            type="button"
            onClick={() => setView("integrations")}
            className={navBtn(view === "integrations")}
          >
            Integrations
          </button>
          <button
            type="button"
            onClick={() => setView("account")}
            className={navBtn(view === "account")}
          >
            {session ? "Account & Connections" : "Sign In / Register"}
          </button>
          {session && (
            <>
              <button
                type="button"
                onClick={() => setView("publishing")}
                className={navBtn(view === "publishing")}
              >
                Drafts &amp; Publishing
              </button>
              <button
                type="button"
                onClick={() => setView("calendar")}
                className={navBtn(view === "calendar")}
              >
                Calendar &amp; Media
              </button>
            </>
          )}
        </div>
        {session && (
          <span className="text-xs text-slate-600 dark:text-slate-400">
            Signed in as {session.user.email}
          </span>
        )}
      </div>

      {view === "overview" ? (
        <LandingPage />
      ) : view === "integrations" ? (
        <IntegrationsPage />
      ) : view === "publishing" && session ? (
        <PublishingPage csrfToken={session.csrfToken} />
      ) : view === "calendar" && session ? (
        <CalendarAndMediaPage csrfToken={session.csrfToken} />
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
          onAuthenticated={(auth) => {
            setSession(auth);
            setView("account");
          }}
        />
      )}
    </AppLayout>
  );
}
