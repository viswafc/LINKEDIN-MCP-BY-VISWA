import type { ReactNode } from "react";
import { APP_NAME, REPOSITORY_URL } from "@linkedin-mcp/shared";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <a href="#top" className="text-base font-semibold tracking-tight text-slate-900">
            {APP_NAME}
          </a>
          <nav aria-label="Primary navigation" className="flex items-center gap-5 text-sm">
            <a href="#status" className="text-slate-600 hover:text-blue-700 focus:outline-blue-600">
              Status
            </a>
            <a
              href="#clients"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600"
            >
              AI Clients
            </a>
            <a
              href="#roadmap"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600"
            >
              Roadmap
            </a>
            <a
              href={`${REPOSITORY_URL}#readme`}
              target="_blank"
              rel="noreferrer"
              className="text-slate-600 hover:text-blue-700 focus:outline-blue-600"
            >
              Docs
            </a>
            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700"
            >
              GitHub
            </a>
          </nav>
        </div>
      </header>

      <main id="top" className="mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-6">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>Independent project by VISWA AG.</span>
          <span>
            Not affiliated with or endorsed by LinkedIn, Microsoft, OpenAI, Anthropic, or Google.
          </span>
        </div>
      </footer>
    </div>
  );
}
