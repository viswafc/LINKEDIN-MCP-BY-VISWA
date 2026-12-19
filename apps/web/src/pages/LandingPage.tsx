import { useCallback, useEffect, useState } from "react";
import {
  APP_NAME,
  PLANNED_CAPABILITIES,
  REPOSITORY_URL,
  SUPPORTED_CLIENT_TARGETS,
} from "@linkedin-mcp/shared";
import { StatusBadge } from "../components/StatusBadge.js";
import type { NavTarget } from "../layouts/AppLayout.js";
import { fetchBackendStatus, type BackendConnectivityState } from "../services/systemApi.js";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: BackendConnectivityState };

interface LandingPageProps {
  onNavigate?: (view: NavTarget, hash?: string) => void;
  isAuthenticated?: boolean;
}

const HOSTED_MCP_URL = "https://linkedin-mcp-by-viswa-api.onrender.com/mcp";

export function LandingPage({ onNavigate, isAuthenticated = false }: LandingPageProps) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [copied, setCopied] = useState(false);

  const loadStatus = useCallback(async (signal?: AbortSignal) => {
    setState({ kind: "loading" });
    try {
      const data = await fetchBackendStatus(signal);
      setState({ kind: "ready", data });
    } catch (err) {
      if (signal?.aborted) return;
      setState({
        kind: "error",
        message: err instanceof Error ? err.message : "Unable to reach backend API",
      });
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(controller.signal);
    return () => controller.abort();
  }, [loadStatus]);

  const mcpEndpointUrl =
    typeof window !== "undefined" &&
    window.location.origin.startsWith("https://") &&
    !window.location.hostname.includes("localhost")
      ? `${window.location.origin}/mcp`
      : HOSTED_MCP_URL;

  async function handleCopyEndpoint() {
    try {
      await navigator.clipboard.writeText(mcpEndpointUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-14">
      {/* Hero Section */}
      <section
        id="product"
        className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-10"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] opacity-35 dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)]"
        />
        <div className="relative grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="neutral" label="Open Source · MIT License" />
              {state.kind === "ready" ? (
                <StatusBadge
                  tone="success"
                  label={`v${state.data.systemInfo.version} · ${state.data.systemInfo.mcp.toolCount} MCP Tools Live`}
                />
              ) : (
                <StatusBadge tone="neutral" label="Streamable HTTP MCP · OAuth 2.1" />
              )}
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white sm:text-5xl">
              Your LinkedIn. Your AI.{" "}
              <span className="bg-gradient-to-r from-blue-600 to-blue-800 bg-clip-text text-transparent dark:from-blue-400 dark:to-cyan-300">
                Your control.
              </span>
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300 sm:text-lg">
              Create, refine, publish and schedule LinkedIn content directly from your favorite
              compatible AI assistant. Connect your LinkedIn account once, choose Review, Direct, or
              Draft-Only authorization, and retain full control over credentials and permissions.
            </p>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={() => onNavigate?.("account")}
                className="rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                {isAuthenticated ? "Open Dashboard" : "Get Started"}
              </button>
              <a
                href={REPOSITORY_URL}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-blue-400"
              >
                View on GitHub
              </a>
            </div>
          </div>

          {/* Lightweight Architecture & Illustrative Chat-to-Publish Preview */}
          <div className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-5 shadow-inner dark:border-slate-700 dark:bg-slate-950/80">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
                <span className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  Illustrative Chat-to-Publish Flow
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none" />
                  OAuth 2.1 + PKCE
                </span>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">
                    1. Compatible AI Assistant
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-400">
                    &ldquo;Draft a LinkedIn post with this image and publish it.&rdquo;
                  </p>
                </div>
                <div
                  className="flex justify-center text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                >
                  ↓
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900 dark:bg-blue-950/40">
                  <p className="font-semibold text-blue-900 dark:text-blue-200">
                    2. {APP_NAME} (`/mcp`)
                  </p>
                  <p className="mt-1 text-blue-800 dark:text-blue-300">
                    Ingests image, converts WebP→PNG, checks stored policy (`REVIEW` / `DIRECT`),
                    escapes Little Text delimiters, and enforces idempotency.
                  </p>
                </div>
                <div
                  className="flex justify-center text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                >
                  ↓
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
                  <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                    3. Official LinkedIn API Receipt
                  </p>
                  <p className="mt-1 text-emerald-800 dark:text-emerald-300">
                    Publishes with AES-256-GCM decrypted user token and returns post URN + URL.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Service Status */}
      <section
        id="status"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
              Live Service Status
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real-time status reported by `/api/v1/system/info` and `/health/ready`.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700 dark:border-slate-700 dark:text-slate-200"
          >
            Refresh
          </button>
        </div>

        {state.kind === "loading" && (
          <p role="status" className="mt-4 text-sm text-slate-600 dark:text-slate-300">
            Checking backend API and database readiness...
          </p>
        )}

        {state.kind === "error" && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200"
          >
            Backend unreachable: {state.message}
          </div>
        )}

        {state.kind === "ready" && (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
                API Server
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                Connected (v{state.data.systemInfo.version})
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
                PostgreSQL
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {state.data.readiness.checks.database === "up"
                  ? "Ready"
                  : state.data.readiness.checks.database === "not_configured"
                    ? "Not Configured"
                    : "Unavailable"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
                MCP Transport
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {state.data.systemInfo.mcp.enabled
                  ? `Streamable HTTP (${state.data.systemInfo.mcp.toolCount} tools)`
                  : "Disabled"}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <p className="text-xs font-medium text-slate-500 uppercase dark:text-slate-400">
                LinkedIn OAuth
              </p>
              <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                {state.data.systemInfo.capabilities.linkedinIntegration.oauthConfigured
                  ? state.data.systemInfo.capabilities.linkedinIntegration.livePublishEnabled
                    ? "Configured & Live Enabled"
                    : "Configured (Gated)"
                  : "Not Configured"}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Product Features */}
      <section id="features" className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Product Capabilities
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Built for daily LinkedIn publishing from AI chat while keeping credentials isolated and
            human controls explicit.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PLANNED_CAPABILITIES.map((cap) => (
            <div
              key={cap.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <StatusBadge
                  tone={cap.status === "live_verified" ? "success" : "neutral"}
                  label={cap.status === "live_verified" ? "Live Verified" : "Implemented"}
                />
              </div>
              <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
                {cap.name}
              </h3>
            </div>
          ))}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <StatusBadge tone="neutral" label="Implemented" />
            <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
              Multi-Account Isolation &amp; Account Deletion
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              Strict tenant scoping, LinkedIn disconnect controls, and full account removal.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <StatusBadge tone="neutral" label="MIT Open Source" />
            <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-white">
              Self-Hostable Docker &amp; Neon Stack
            </h3>
            <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
              Run on free cloud infrastructure or self-host with Node.js, PostgreSQL, and S3/B2.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8"
      >
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          How It Works
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <div className="space-y-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              1
            </span>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Connect Your LinkedIn Account
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Register, sign in, and authorize LinkedIn via official OAuth 2.0. Tokens are encrypted
              server-side and never exposed to AI assistants.
            </p>
          </div>
          <div className="space-y-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              2
            </span>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Authorize Your AI Assistant
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Add the MCP endpoint in ChatGPT, Claude, Cursor, VS Code, or Gemini CLI and complete
              scoped OAuth 2.1 + PKCE consent.
            </p>
          </div>
          <div className="space-y-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-blue-100 text-sm font-bold text-blue-800 dark:bg-blue-950 dark:text-blue-300">
              3
            </span>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Create, Approve &amp; Publish
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Draft text and attach images in chat. Choose Review Mode (default), Direct Publishing
              Mode, or Draft-Only Mode from your Account settings.
            </p>
          </div>
        </div>
      </section>

      {/* MCP Connection Endpoint */}
      <section
        id="mcp-endpoint"
        className="rounded-2xl border border-blue-200 bg-blue-50/60 p-6 dark:border-blue-900 dark:bg-blue-950/30 sm:p-8"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Public MCP Server Endpoint
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Streamable HTTP transport protected by OAuth 2.1 (RS256 JWKS, PKCE S256, RFC 8707
              resource binding).
            </p>
          </div>
          <a
            href={`${REPOSITORY_URL}/blob/main/INSTALL.md`}
            target="_blank"
            rel="noreferrer"
            className="text-sm font-semibold text-blue-700 underline dark:text-blue-400"
          >
            Read Installation Guide →
          </a>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <code className="flex-1 overflow-x-auto rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            {mcpEndpointUrl}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyEndpoint()}
            className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-blue-700 dark:hover:bg-blue-600"
          >
            {copied ? "Copied!" : "Copy MCP URL"}
          </button>
        </div>
      </section>

      {/* AI Client Integrations */}
      <section id="integrations" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              AI Client Integrations
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Compatibility depends on each AI client&apos;s remote MCP and OAuth 2.1 support.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.("integrations")}
            className="text-sm font-semibold text-blue-700 hover:underline dark:text-blue-400"
          >
            Open Config Generator →
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {SUPPORTED_CLIENT_TARGETS.map((client) => (
            <div
              key={client.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-white">{client.name}</h3>
                <StatusBadge
                  tone={client.status === "Live verified" ? "success" : "neutral"}
                  label={client.status}
                />
              </div>
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{client.mode}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Privacy & Security */}
      <section
        id="security"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Security &amp; Privacy Architecture
          </h2>
          <div className="flex gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onNavigate?.("privacy")}
              className="text-blue-700 hover:underline dark:text-blue-400"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.("terms")}
              className="text-blue-700 hover:underline dark:text-blue-400"
            >
              Terms of Use
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-4 text-sm text-slate-600 dark:text-slate-300 sm:grid-cols-2">
          <ul className="list-disc space-y-2 pl-5">
            <li>Official LinkedIn OAuth 2.0 / OIDC (no password collection or scraping).</li>
            <li>OAuth 2.1 + PKCE S256 + RS256 JWKS for compatible MCP clients.</li>
            <li>AES-256-GCM credential encryption with per-user authenticated additional data.</li>
          </ul>
          <ul className="list-disc space-y-2 pl-5">
            <li>Configurable publishing modes (`REVIEW`, `DIRECT`, `DRAFT_ONLY`) per account.</li>
            <li>Strict user isolation, CSRF protection, rate limiting, and audit trails.</li>
            <li>One-click LinkedIn disconnect, AI grant revocation, and account deletion.</li>
          </ul>
        </div>
      </section>

      {/* FAQ & Known Limitations */}
      <section id="faq" className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Frequently Asked Questions
          </h2>
          <dl className="mt-4 space-y-4 text-sm">
            <div>
              <dt className="font-semibold text-slate-900 dark:text-white">
                Does this require a paid OpenAI or Anthropic API key?
              </dt>
              <dd className="mt-1 text-slate-600 dark:text-slate-300">
                No. Your connected AI assistant generates content and calls MCP tools directly.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900 dark:text-white">
                Can an AI publish without my permission?
              </dt>
              <dd className="mt-1 text-slate-600 dark:text-slate-300">
                New accounts default to Review Mode. AI clients cannot enable Direct Publishing
                Mode—only you can toggle or revoke it from Account settings.
              </dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-900 dark:text-white">
                Can I self-host this on my own server?
              </dt>
              <dd className="mt-1 text-slate-600 dark:text-slate-300">
                Yes. Clone the MIT-licensed repository and follow `INSTALL.md` using Node.js 22+ or
                Docker Compose with PostgreSQL.
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            Known Limitations &amp; Hosting Notes
          </h2>
          <ul className="mt-4 list-disc space-y-2 pl-5 text-sm text-slate-600 dark:text-slate-300">
            <li>
              <strong>ChatGPT Connector Tier:</strong> Direct custom remote MCP connectors require a
              supported ChatGPT workspace or Developer Mode plan.
            </li>
            <li>
              <strong>Free-Tier Cold Starts:</strong> The hosted community service sleeps after 15
              minutes of inactivity (~30–50s wake-up) and enforces per-user storage/draft quotas.
            </li>
            <li>
              <strong>LinkedIn Read-Back:</strong> Standard `w_member_social` permissions allow
              publishing without feed read-back verification (`API_ACCEPTED_UNVERIFIED`).
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
