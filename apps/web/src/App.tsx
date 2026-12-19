import { useCallback, useEffect, useState } from "react";
import type { AuthSessionResponse } from "@linkedin-mcp/shared";
import { AppLayout, type NavTarget } from "./layouts/AppLayout.js";
import { AccountPage } from "./pages/AccountPage.js";
import { AuthPage } from "./pages/AuthPage.js";
import { CalendarAndMediaPage } from "./pages/CalendarAndMediaPage.js";
import { IntegrationsPage } from "./pages/IntegrationsPage.js";
import { LandingPage } from "./pages/LandingPage.js";
import { PrivacyPolicyPage, TermsOfUsePage } from "./pages/LegalPages.js";
import { PublishingPage } from "./pages/PublishingPage.js";
import { fetchCurrentUser } from "./services/authApi.js";
import { fetchBackendStatus } from "./services/systemApi.js";

function resolveViewFromLocation(): NavTarget {
  const params = new URLSearchParams(window.location.search);
  if (
    params.get("linkedin") === "connected" ||
    params.get("google") === "connected" ||
    params.get("google") === "linked" ||
    params.has("googleError")
  ) {
    return "account";
  }
  const tab = params.get("tab");
  if (tab === "publishing") return "publishing";
  if (tab === "calendar") return "calendar";
  if (tab === "integrations") return "integrations";
  if (tab === "account") return "account";

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/account") return "account";
  if (path === "/integrations") return "integrations";
  if (path === "/publishing") return "publishing";
  if (path === "/calendar") return "calendar";
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  return "overview";
}

function pathForView(view: NavTarget): string {
  switch (view) {
    case "account":
      return "/account";
    case "integrations":
      return "/integrations";
    case "publishing":
      return "/publishing";
    case "calendar":
      return "/calendar";
    case "privacy":
      return "/privacy";
    case "terms":
      return "/terms";
    default:
      return "/";
  }
}

export function App() {
  const [view, setView] = useState<NavTarget>(() => resolveViewFromLocation());
  const [session, setSession] = useState<AuthSessionResponse | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [googleSignInConfigured, setGoogleSignInConfigured] = useState(false);

  const navigate = useCallback((nextView: NavTarget, hash?: string) => {
    setView(nextView);
    const targetPath = pathForView(nextView) + (hash ?? "");
    if (window.location.pathname + window.location.hash !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
    if (hash) {
      const id = hash.replace(/^#/, "");
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView?.({ behavior: "smooth" });
      }, 0);
    } else if (!navigator.userAgent.includes("jsdom")) {
      window.scrollTo?.({ top: 0, behavior: "smooth" });
    }
  }, []);

  useEffect(() => {
    const titles: Record<NavTarget, string> = {
      overview: "LINKEDIN MCP BY VISWA — Your LinkedIn. Your AI. Your control.",
      integrations: "AI Integrations — LINKEDIN MCP BY VISWA",
      account: "Account & Connections — LINKEDIN MCP BY VISWA",
      publishing: "Drafts & Publishing — LINKEDIN MCP BY VISWA",
      calendar: "Calendar & Media — LINKEDIN MCP BY VISWA",
      privacy: "Privacy Policy — LINKEDIN MCP BY VISWA",
      terms: "Terms of Use — LINKEDIN MCP BY VISWA",
    };
    document.title = titles[view];
  }, [view]);

  useEffect(() => {
    const onPopState = () => setView(resolveViewFromLocation());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchBackendStatus(controller.signal)
      .then((res) => {
        setOauthConfigured(res.systemInfo.capabilities.linkedinIntegration.oauthConfigured);
        setGoogleSignInConfigured(Boolean(res.systemInfo.capabilities.googleSignInConfigured));
      })
      .catch(() => {
        setOauthConfigured(false);
        setGoogleSignInConfigured(false);
      });

    void fetchCurrentUser()
      .then((restored) => {
        if (!restored) return;
        setSession(restored);
        const params = new URLSearchParams(window.location.search);
        if (
          params.get("linkedin") === "connected" ||
          params.get("google") === "connected" ||
          params.get("google") === "linked"
        ) {
          setView("account");
          window.history.replaceState({}, "", "/account");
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
    <AppLayout activeView={view} isAuthenticated={Boolean(session)} onNavigate={navigate}>
      {session && (
        <div
          aria-label="Workspace navigation"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800"
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => navigate("overview")}
              className={navBtn(view === "overview")}
            >
              System Overview
            </button>
            <button
              type="button"
              onClick={() => navigate("integrations")}
              className={navBtn(view === "integrations")}
            >
              Integrations
            </button>
            <button
              type="button"
              onClick={() => navigate("account")}
              className={navBtn(view === "account")}
            >
              Account &amp; Connections
            </button>
            <button
              type="button"
              onClick={() => navigate("publishing")}
              className={navBtn(view === "publishing")}
            >
              Drafts &amp; Publishing
            </button>
            <button
              type="button"
              onClick={() => navigate("calendar")}
              className={navBtn(view === "calendar")}
            >
              Calendar &amp; Media
            </button>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Signed in as {session.user.email}
          </span>
        </div>
      )}

      {view === "overview" ? (
        <LandingPage onNavigate={navigate} isAuthenticated={Boolean(session)} />
      ) : view === "integrations" ? (
        <IntegrationsPage />
      ) : view === "privacy" ? (
        <PrivacyPolicyPage onBackHome={() => navigate("overview")} />
      ) : view === "terms" ? (
        <TermsOfUsePage onBackHome={() => navigate("overview")} />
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
            navigate("overview");
          }}
        />
      ) : (
        <AuthPage
          googleSignInConfigured={googleSignInConfigured}
          onAuthenticated={(next) => {
            setSession(next);
            navigate("account");
          }}
        />
      )}
    </AppLayout>
  );
}
