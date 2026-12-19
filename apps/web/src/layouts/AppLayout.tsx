import { useEffect, useRef, useState, type ReactNode } from "react";
import { APP_NAME, REPOSITORY_URL } from "@linkedin-mcp/shared";

export type NavTarget =
  "overview" | "integrations" | "account" | "publishing" | "calendar" | "privacy" | "terms";

type ActiveNavKey =
  "features" | "how-it-works" | "integrations" | "security" | "documentation" | null;

interface AppLayoutProps {
  children: ReactNode;
  activeView?: NavTarget;
  isAuthenticated?: boolean;
  onNavigate?: (view: NavTarget, hash?: string) => void;
}

function resolveNavFromHash(hash: string): ActiveNavKey {
  if (hash === "#how-it-works") return "how-it-works";
  if (hash === "#security") return "security";
  return "features";
}

export function AppLayout({
  children,
  activeView = "overview",
  isAuthenticated = false,
  onNavigate,
}: AppLayoutProps) {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("linkedin-mcp-theme") === "dark";
    } catch {
      return false;
    }
  });
  const [activeNav, setActiveNav] = useState<ActiveNavKey>(() => {
    if (activeView === "integrations") return "integrations";
    if (activeView !== "overview") return null;
    return typeof window !== "undefined" ? resolveNavFromHash(window.location.hash) : "features";
  });
  const clickLockUntilRef = useRef<number>(0);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      window.localStorage.setItem("linkedin-mcp-theme", dark ? "dark" : "light");
    } catch {
      // Ignore storage access errors in sandboxed environments
    }
  }, [dark]);

  useEffect(() => {
    if (activeView === "integrations") {
      setActiveNav("integrations");
      return;
    }
    if (activeView !== "overview") {
      setActiveNav(null);
      return;
    }
    setActiveNav(resolveNavFromHash(window.location.hash));

    const onHashOrPop = () => {
      if (window.location.pathname.replace(/\/+$/, "") === "/integrations") {
        setActiveNav("integrations");
      } else {
        setActiveNav(resolveNavFromHash(window.location.hash));
      }
    };
    window.addEventListener("hashchange", onHashOrPop);
    window.addEventListener("popstate", onHashOrPop);

    if (typeof IntersectionObserver === "undefined") {
      return () => {
        window.removeEventListener("hashchange", onHashOrPop);
        window.removeEventListener("popstate", onHashOrPop);
      };
    }

    const sectionPairs: Array<{ id: string; key: ActiveNavKey }> = [
      { id: "capabilities", key: "features" },
      { id: "how-it-works", key: "how-it-works" },
      { id: "security", key: "security" },
    ];
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < clickLockUntilRef.current) return;
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const match = sectionPairs.find((s) => s.id === entry.target.id);
            if (match) {
              setActiveNav(match.key);
              break;
            }
          }
        }
      },
      { rootMargin: "-88px 0px -55% 0px", threshold: 0.05 },
    );

    for (const { id } of sectionPairs) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("hashchange", onHashOrPop);
      window.removeEventListener("popstate", onHashOrPop);
    };
  }, [activeView]);

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    view: NavTarget,
    hash?: string,
    navKey?: ActiveNavKey,
  ) => {
    if (navKey !== undefined) {
      clickLockUntilRef.current = Date.now() + 700;
      setActiveNav(navKey);
    }
    if (!onNavigate) return;
    e.preventDefault();
    onNavigate(view, hash);
  };

  const navLinkCls = (isActive: boolean) =>
    `relative z-10 rounded-full px-3.5 py-1.5 font-label text-label-lg font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${
      isActive
        ? "bg-light-primary text-light-on-primary shadow-sm dark:bg-dark-primary dark:text-dark-on-primary"
        : "text-light-on-surface-variant hover:text-light-on-surface dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface"
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-light-background font-body text-light-on-background antialiased transition-colors selection:bg-light-primary selection:text-light-on-primary dark:bg-dark-background dark:text-dark-on-background">
      {/* Sticky Header (Exact Stitch Layout) */}
      <header className="sticky top-0 z-40 border-b border-light-outline-variant bg-light-surface/95 backdrop-blur-md dark:border-dark-outline-variant dark:bg-dark-surface/95">
        <div className="mx-auto flex h-[72px] max-w-[1200px] items-center justify-between gap-gutter-sm px-gutter-md md:px-page-margin">
          {/* Brand Mark with Exact Owner Logo */}
          <a
            href="/"
            onClick={(e) => handleNavClick(e, "overview", "#top")}
            className="inline-flex min-w-0 items-center gap-gutter-sm rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary"
          >
            <img
              src="/images/logo.png"
              alt="LinkedIn MCP logo"
              className="h-9 w-9 shrink-0 rounded-md object-cover shadow-sm"
            />
            <span className="truncate font-headline text-label-lg font-semibold tracking-tight text-light-on-surface dark:text-dark-on-surface">
              LINKEDIN MCP
            </span>
          </a>

          {/* Primary Navigation */}
          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-gutter-xs"
          >
            <div className="hidden items-center rounded-full border border-light-outline-variant/60 bg-light-surface-container/80 p-1 dark:border-dark-outline-variant/60 dark:bg-dark-surface-container/80 lg:flex">
              <a
                href="/#capabilities"
                aria-current={activeNav === "features" ? "true" : undefined}
                onClick={(e) => handleNavClick(e, "overview", "#capabilities", "features")}
                className={navLinkCls(activeNav === "features")}
              >
                Features
              </a>
              <a
                href="/#how-it-works"
                aria-current={activeNav === "how-it-works" ? "true" : undefined}
                onClick={(e) => handleNavClick(e, "overview", "#how-it-works", "how-it-works")}
                className={navLinkCls(activeNav === "how-it-works")}
              >
                How It Works
              </a>
              <a
                href="/integrations"
                aria-current={activeNav === "integrations" ? "page" : undefined}
                onClick={(e) => handleNavClick(e, "integrations", undefined, "integrations")}
                className={navLinkCls(activeNav === "integrations")}
              >
                AI Integrations
              </a>
              <a
                href="/#security"
                aria-current={activeNav === "security" ? "true" : undefined}
                onClick={(e) => handleNavClick(e, "overview", "#security", "security")}
                className={navLinkCls(activeNav === "security")}
              >
                Security
              </a>
              <a
                href={`${REPOSITORY_URL}#readme`}
                target="_blank"
                rel="noreferrer"
                className={navLinkCls(activeNav === "documentation")}
              >
                Documentation
              </a>
            </div>

            {/* Action Cluster */}
            <div className="flex shrink-0 items-center gap-gutter-sm">
              <button
                type="button"
                onClick={() => setDark((prev) => !prev)}
                aria-pressed={dark}
                aria-label={dark ? "Light Mode" : "Dark Mode"}
                title="Toggle color theme"
                className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-light-outline-variant bg-light-surface-container-low text-light-on-surface transition-all hover:-translate-y-0.5 hover:bg-light-surface-container active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface dark:hover:bg-dark-surface-container-high"
              >
                {dark ? (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                    <path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0-5a1 1 0 0 1 1 1v2a1 1 0 1 1-2 0V3a1 1 0 0 1 1-1Zm0 17a1 1 0 0 1 1 1v2a1 1 0 1 1-2 0v-2a1 1 0 0 1 1-1ZM4.22 5.64a1 1 0 0 1 1.42 0l1.41 1.41a1 1 0 1 1-1.41 1.42L4.22 7.05a1 1 0 0 1 0-1.41Zm12.73 12.72a1 1 0 0 1 1.41 0l1.42 1.42a1 1 0 0 1-1.42 1.41l-1.41-1.41a1 1 0 0 1 0-1.42ZM2 12a1 1 0 0 1 1-1h2a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1Zm16 0a1 1 0 0 1 1-1h2a1 1 0 1 1 0 2h-2a1 1 0 0 1-1-1Zm-11.95 6.36a1 1 0 0 1 0 1.42l-1.41 1.41a1 1 0 0 1-1.42-1.41l1.42-1.42a1 1 0 0 1 1.41 0Zm12.73-12.72a1 1 0 0 1 0 1.41l-1.42 1.42a1 1 0 0 1-1.41-1.42l1.41-1.41a1 1 0 0 1 1.42 0Z" />
                  </svg>
                ) : (
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-current">
                    <path d="M12.1 22c-5.5 0-10-4.5-10-10 0-4.7 3.2-8.7 7.8-9.7a1 1 0 0 1 1.1 1.4A7.5 7.5 0 0 0 19.3 14a1 1 0 0 1 1.4 1.1A10 10 0 0 1 12.1 22Z" />
                  </svg>
                )}
                <span className="sr-only">{dark ? "Light Mode" : "Dark Mode"}</span>
              </button>

              <a
                href="/account"
                onClick={(e) => handleNavClick(e, "account")}
                className="hidden items-center justify-center gap-gutter-xs rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-2 font-label text-label-lg font-semibold text-light-on-surface shadow-sm whitespace-nowrap transition-all hover:-translate-y-0.5 hover:bg-light-surface-container-low active:translate-y-0 dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface dark:hover:bg-dark-surface-container sm:inline-flex"
              >
                <span
                  className="material-symbols-outlined text-[18px] text-light-secondary dark:text-dark-secondary"
                  aria-hidden="true"
                >
                  login
                </span>
                <span>{isAuthenticated ? "Account" : "Sign In"}</span>
              </a>

              {!isAuthenticated && (
                <a
                  href="/account"
                  onClick={(e) => handleNavClick(e, "account")}
                  className="stitch-btn-primary inline-flex items-center justify-center gap-gutter-xs rounded-full bg-light-primary px-gutter-md py-2 font-label text-label-lg font-semibold text-light-on-primary shadow-md whitespace-nowrap transition-all hover:-translate-y-0.5 hover:bg-light-primary-container active:translate-y-0 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-container sm:px-gutter-lg"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    bolt
                  </span>
                  <span>Get Started</span>
                </a>
              )}
            </div>
          </nav>
        </div>
      </header>

      <main
        id="top"
        className="mx-auto w-full max-w-[1200px] flex-1 px-gutter-md py-8 md:px-page-margin"
      >
        {children}
      </main>

      {/* Footer (Exact Stitch Layout) */}
      <footer className="border-t border-light-outline-variant bg-light-surface-container-low dark:border-dark-outline-variant dark:bg-dark-surface-container">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-gutter-md px-gutter-md py-gutter-xl md:flex-row md:items-center md:px-page-margin">
          <div className="flex flex-col gap-gutter-xs">
            <span className="font-label text-label-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
              {APP_NAME} · MIT License · Built by VISWA AG
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Independent open-source MCP server. Not affiliated with LinkedIn, Microsoft, OpenAI,
              Anthropic, or Google.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-lg">
            <a
              href="/privacy"
              onClick={(e) => handleNavClick(e, "privacy")}
              className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-primary dark:text-dark-on-surface-variant dark:hover:text-dark-primary"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleNavClick(e, "terms")}
              className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-primary dark:text-dark-on-surface-variant dark:hover:text-dark-primary"
            >
              Terms of Use
            </a>
            <a
              href={`${REPOSITORY_URL}/blob/main/SECURITY.md`}
              target="_blank"
              rel="noreferrer"
              className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-primary dark:text-dark-on-surface-variant dark:hover:text-dark-primary"
            >
              Security Policy
            </a>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="font-label text-label-md font-semibold text-light-on-surface-variant hover:text-light-primary dark:text-dark-on-surface-variant dark:hover:text-dark-primary"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
