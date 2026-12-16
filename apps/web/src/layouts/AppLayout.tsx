import { useEffect, useState, type ReactNode } from "react";
import { APP_NAME, REPOSITORY_URL } from "@linkedin-mcp/shared";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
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

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a
            href="#top"
            className="text-base font-semibold tracking-tight text-slate-900 dark:text-white"
          >
            {APP_NAME}
          </a>
          <nav
            aria-label="Primary navigation"
            className="flex flex-wrap items-center gap-4 text-sm"
          >
            <a
              href="#status"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Status
            </a>
            <a
              href="#clients"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              AI Clients
            </a>
            <a
              href="#security"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Security
            </a>
            <a
              href="#roadmap"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Roadmap
            </a>
            <a
              href={`${REPOSITORY_URL}#readme`}
              target="_blank"
              rel="noreferrer"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600 dark:text-slate-300 dark:hover:text-blue-400"
            >
              Docs
            </a>
            <button
              type="button"
              onClick={() => setDark((prev) => !prev)}
              aria-pressed={dark}
              title="Toggle color theme"
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-blue-400"
            >
              {dark ? "Light Mode" : "Dark Mode"}
            </button>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:text-slate-200 dark:hover:border-blue-400"
            >
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <main id="top" className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Independent open-source project by VISWA AG (MIT License).</span>
          <span>
            Not affiliated with or endorsed by LinkedIn, Microsoft, OpenAI, Anthropic, or Google.
          </span>
        </div>
      </footer>
    </div>
  );
}
