import { useEffect, useState, type ReactNode } from "react";
import { APP_NAME, REPOSITORY_URL } from "@linkedin-mcp/shared";

export type NavTarget =
  "overview" | "integrations" | "account" | "publishing" | "calendar" | "privacy" | "terms";

interface AppLayoutProps {
  children: ReactNode;
  isAuthenticated?: boolean;
  onNavigate?: (view: NavTarget, hash?: string) => void;
}

export function AppLayout({ children, isAuthenticated = false, onNavigate }: AppLayoutProps) {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("linkedin-mcp-theme") === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    try {
      window.localStorage.setItem("linkedin-mcp-theme", dark ? "dark" : "light");
    } catch {
      // Ignore storage access errors in sandboxed environments
    }
  }, [dark]);

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    view: NavTarget,
    hash?: string,
  ) => {
    if (!onNavigate) return;
    e.preventDefault();
    onNavigate(view, hash);
  };

  const linkCls =
    "rounded-full px-3 py-1.5 font-medium text-light-on-surface-variant transition-colors hover:text-light-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:text-dark-on-surface-variant dark:hover:text-dark-primary dark:focus-visible:outline-dark-primary";

  return (
    <div className="flex min-h-screen flex-col bg-light-background font-body text-light-on-background transition-colors dark:bg-dark-background dark:text-dark-on-background">
      <header className="sticky top-0 z-30 border-b border-light-outline-variant bg-light-surface/95 backdrop-blur-md dark:border-dark-outline-variant dark:bg-dark-surface/95">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            onClick={(e) => handleNavClick(e, "overview", "#top")}
            className="flex items-center gap-2.5 rounded-md font-headline text-sm font-bold tracking-tight text-light-on-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:text-dark-on-surface sm:text-base"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-light-primary to-light-primary-container text-xs font-extrabold text-light-on-primary shadow-sm"
            >
              in
            </span>
            <span>{APP_NAME}</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-2 text-sm sm:gap-3"
          >
            <a
              href="/#features"
              onClick={(e) => handleNavClick(e, "overview", "#features")}
              className={linkCls}
            >
              Features
            </a>
            <a
              href="/#how-it-works"
              onClick={(e) => handleNavClick(e, "overview", "#how-it-works")}
              className={linkCls}
            >
              How It Works
            </a>
            <a
              href="/integrations"
              onClick={(e) => handleNavClick(e, "integrations")}
              className={linkCls}
            >
              AI Integrations
            </a>
            <a
              href="/#security"
              onClick={(e) => handleNavClick(e, "overview", "#security")}
              className={linkCls}
            >
              Security
            </a>
            <a
              href={`${REPOSITORY_URL}#readme`}
              target="_blank"
              rel="noreferrer"
              className={linkCls}
            >
              Documentation
            </a>
            <a href={REPOSITORY_URL} target="_blank" rel="noreferrer" className={linkCls}>
              GitHub
            </a>
            <button
              type="button"
              onClick={() => setDark((prev) => !prev)}
              aria-pressed={dark}
              title="Toggle color theme"
              className="rounded-md border border-light-outline-variant bg-light-surface-container-low px-2.5 py-1.5 text-xs font-semibold text-light-on-surface transition-all hover:-translate-y-0.5 hover:bg-light-surface-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface dark:hover:bg-dark-surface-container-high"
            >
              {dark ? "Light Mode" : "Dark Mode"}
            </button>
            <a
              href="/account"
              onClick={(e) => handleNavClick(e, "account")}
              className="rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-1.5 text-xs font-semibold text-light-on-surface shadow-xs transition-all hover:-translate-y-0.5 hover:bg-light-surface-container-low dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface dark:hover:bg-dark-surface-container"
            >
              {isAuthenticated ? "Account" : "Sign In"}
            </a>
            {!isAuthenticated && (
              <a
                href="/account"
                onClick={(e) => handleNavClick(e, "account")}
                className="stitch-btn-primary rounded-full bg-light-primary px-4 py-1.5 text-xs font-semibold text-light-on-primary transition-all hover:-translate-y-0.5 hover:bg-light-primary-container focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-container"
              >
                Get Started
              </a>
            )}
          </nav>
        </div>
      </header>

      <main id="top" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-light-outline-variant bg-light-surface-container-low dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="font-semibold text-light-on-surface dark:text-dark-on-surface">
              {APP_NAME} · MIT License · Built by VISWA AG
            </p>
            <p>
              Independent open-source MCP server. Not affiliated with LinkedIn, Microsoft, OpenAI,
              Anthropic, or Google.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/privacy"
              onClick={(e) => handleNavClick(e, "privacy")}
              className="hover:text-light-primary dark:hover:text-dark-primary"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleNavClick(e, "terms")}
              className="hover:text-light-primary dark:hover:text-dark-primary"
            >
              Terms of Use
            </a>
            <a
              href={`${REPOSITORY_URL}/blob/main/SECURITY.md`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-light-primary dark:hover:text-dark-primary"
            >
              Security Policy
            </a>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-light-primary dark:hover:text-dark-primary"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
