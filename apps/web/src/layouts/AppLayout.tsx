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
    "text-slate-600 transition-colors hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400";

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/90 backdrop-blur-md dark:border-slate-800/90 dark:bg-slate-900/90">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            onClick={(e) => handleNavClick(e, "overview", "#top")}
            className="flex items-center gap-2.5 text-sm font-bold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:text-white sm:text-base"
          >
            <span
              aria-hidden="true"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-xs font-extrabold text-white shadow-xs"
            >
              in
            </span>
            <span>{APP_NAME}</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-3 text-sm sm:gap-4"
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
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-600 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-700 dark:text-slate-200 dark:hover:border-blue-400"
            >
              {dark ? "Light Mode" : "Dark Mode"}
            </button>
            <a
              href="/account"
              onClick={(e) => handleNavClick(e, "account")}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:text-slate-100 dark:hover:border-blue-400"
            >
              {isAuthenticated ? "Account" : "Sign In"}
            </a>
            {!isAuthenticated && (
              <a
                href="/account"
                onClick={(e) => handleNavClick(e, "account")}
                className="rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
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

      <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-xs text-slate-500 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="font-medium text-slate-700 dark:text-slate-200">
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
              className="hover:text-blue-700 dark:hover:text-blue-400"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => handleNavClick(e, "terms")}
              className="hover:text-blue-700 dark:hover:text-blue-400"
            >
              Terms of Use
            </a>
            <a
              href={`${REPOSITORY_URL}/blob/main/SECURITY.md`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-blue-700 dark:hover:text-blue-400"
            >
              Security Policy
            </a>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-blue-700 dark:hover:text-blue-400"
            >
              GitHub
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
