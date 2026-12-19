import { useCallback, useEffect, useState } from "react";
import { REPOSITORY_URL } from "@linkedin-mcp/shared";
import type { NavTarget } from "../layouts/AppLayout.js";
import { fetchBackendStatus, type BackendConnectivityState } from "../services/systemApi.js";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: BackendConnectivityState };

type ClientTabId = "chatgpt" | "claude" | "cursor" | "gemini";

interface LandingPageProps {
  onNavigate?: (view: NavTarget, hash?: string) => void;
  isAuthenticated?: boolean;
}

const HOSTED_MCP_URL = "https://linkedin-mcp-by-viswa-api.onrender.com/mcp";

export function LandingPage({ onNavigate, isAuthenticated = false }: LandingPageProps) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<ClientTabId>("chatgpt");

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

  const tabs: Array<{ id: ClientTabId; label: string }> = [
    { id: "chatgpt", label: "ChatGPT" },
    { id: "claude", label: "Claude" },
    { id: "cursor", label: "Cursor & VS Code" },
    { id: "gemini", label: "Gemini CLI" },
  ];

  return (
    <div className="space-y-section">
      {/* Centered 3D Showcase Hero (Exact Stitch Layout) */}
      <section id="product" className="pt-4">
        <div className="mx-auto flex max-w-3xl flex-col items-center gap-gutter-lg text-center">
          {/* Protocol Badges */}
          <div className="flex flex-wrap items-center justify-center gap-gutter-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-light-outline-variant bg-light-surface-container px-3 py-1 text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                code_blocks
              </span>
              <span className="font-label text-label-sm font-semibold">
                Open Source · MIT License
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-3 py-1 text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
              <span
                className="h-2 w-2 rounded-full bg-light-secondary dark:bg-dark-secondary"
                aria-hidden="true"
              />
              <span className="font-label text-label-sm font-semibold">
                {state.kind === "ready"
                  ? `v${state.data.systemInfo.version} · ${state.data.systemInfo.mcp.toolCount ?? 28} MCP Tools Live`
                  : "Streamable HTTP MCP · OAuth 2.1"}
              </span>
            </span>
          </div>

          <h1 className="font-headline text-display-lg-mobile font-bold text-balance text-light-on-surface dark:text-dark-on-surface md:text-display-lg">
            Your LinkedIn. Your AI.{" "}
            <span className="text-light-primary dark:text-dark-primary">Your control.</span>
          </h1>

          <p className="max-w-2xl font-body text-body-lg text-pretty text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Create, refine, publish, and schedule LinkedIn content directly from your AI assistant.
            Connect once, pick Review, Direct, or Draft-Only mode, and keep credentials encrypted on
            your server.
          </p>

          {/* Hero Action Row */}
          <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs">
            <button
              type="button"
              onClick={() => onNavigate?.("account")}
              className="stitch-btn-primary inline-flex items-center justify-center gap-gutter-sm rounded-full bg-light-primary px-gutter-xl py-3.5 font-label text-label-lg font-semibold text-light-on-primary shadow-md transition-all hover:-translate-y-0.5 hover:bg-light-primary-container active:translate-y-0 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-container"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                link
              </span>
              <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
            </button>

            <a
              href={REPOSITORY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-gutter-sm rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-xl py-3.5 font-label text-label-lg font-semibold text-light-on-surface shadow-sm transition-all hover:-translate-y-0.5 hover:bg-light-surface-container-low active:translate-y-0 dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface dark:hover:bg-dark-surface-container"
            >
              <span
                className="material-symbols-outlined text-[20px] text-light-secondary dark:text-dark-secondary"
                aria-hidden="true"
              >
                code
              </span>
              <span>View on GitHub</span>
            </a>
          </div>
        </div>

        {/* 3D Architecture Centerpiece & Interactive Pipeline */}
        <div className="stitch-card mt-12 overflow-hidden rounded-xl border border-light-outline-variant bg-light-surface-container-lowest shadow-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            {/* 3D Render Visual */}
            <div className="flex items-center justify-center bg-light-surface-container-low p-gutter-md dark:bg-dark-surface-container md:p-gutter-lg lg:col-span-7">
              <img
                src="/images/hero-architecture.png"
                alt="3D isometric illustration of AI assistant connected through Streamable HTTP MCP server to the official LinkedIn API"
                className="h-[300px] w-full rounded-lg border border-light-outline-variant object-cover dark:border-dark-outline-variant md:h-[360px]"
              />
            </div>

            {/* Live Chat-to-Publish Pipeline */}
            <div className="flex flex-col justify-between gap-gutter-md border-t border-light-outline-variant p-gutter-lg dark:border-dark-outline-variant md:p-gutter-xl lg:col-span-5 lg:border-t-0 lg:border-l">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md font-semibold tracking-wider text-light-on-surface-variant uppercase dark:text-dark-on-surface-variant">
                  Chat-to-Publish Flow
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-2.5 py-1 text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-light-secondary dark:bg-dark-secondary"
                    aria-hidden="true"
                  />
                  <span className="font-label text-label-sm font-semibold">OAuth 2.1 + PKCE</span>
                </span>
              </div>

              <ol className="flex flex-col gap-gutter-sm">
                <li className="flex items-start gap-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md dark:border-dark-outline-variant dark:bg-dark-surface-container">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-light-primary font-label text-label-sm font-semibold text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary">
                    1
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Compatible AI Assistant
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      &ldquo;Draft a LinkedIn post with up to 20 images or a PDF and publish.&rdquo;
                    </span>
                  </div>
                </li>

                <li className="flex items-start gap-gutter-sm rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md dark:border-dark-outline-variant dark:bg-dark-surface-container">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-light-primary-container font-label text-label-sm font-semibold text-light-on-primary-container dark:bg-dark-primary-container dark:text-dark-on-primary-container">
                    2
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                      MCP Server (<code className="font-mono text-mono-sm">/mcp</code>)
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Converts WebP/PDF→PNG, enforces policy (REVIEW / DIRECT), escapes delimiters.
                    </span>
                  </div>
                </li>

                <li className="flex items-start gap-gutter-sm rounded-md border border-light-secondary bg-light-secondary-container/40 p-gutter-md dark:border-dark-secondary dark:bg-dark-secondary-container/30">
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-light-secondary font-label text-label-sm font-semibold text-light-on-secondary dark:bg-dark-secondary dark:text-dark-on-secondary">
                    3
                  </span>
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Official LinkedIn API Receipt
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Publishes with AES-256-GCM decrypted token and returns post URN + URL.
                    </span>
                  </div>
                </li>
              </ol>
            </div>
          </div>

          {/* Live Service Status Bar */}
          <div
            id="status"
            className="border-t border-light-outline-variant bg-light-surface-container-low px-gutter-lg py-gutter-md dark:border-dark-outline-variant dark:bg-dark-surface-container"
          >
            <div className="flex flex-wrap items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-gutter-sm">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-light-secondary dark:bg-dark-secondary"
                />
                <span className="font-label text-label-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                  Live Service Status
                </span>
                {state.kind === "loading" && (
                  <span
                    role="status"
                    className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Checking backend API and database readiness...
                  </span>
                )}
                {state.kind === "ready" && (
                  <span className="font-mono text-mono-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <span>Connected (v{state.data.systemInfo.version})</span> · PostgreSQL:{" "}
                    <span>
                      {state.data.readiness.checks.database === "up"
                        ? "Ready"
                        : state.data.readiness.checks.database === "not_configured"
                          ? "Not Configured"
                          : "Unavailable"}
                    </span>{" "}
                    · MCP:{" "}
                    <span>
                      {state.data.systemInfo.mcp.enabled
                        ? `Enabled (${state.data.systemInfo.mcp.toolCount ?? 28} tools)`
                        : "Disabled"}
                    </span>{" "}
                    · LinkedIn:{" "}
                    <span>
                      {state.data.systemInfo.capabilities.linkedinIntegration.oauthConfigured
                        ? state.data.systemInfo.capabilities.linkedinIntegration.livePublishEnabled
                          ? "Live Enabled"
                          : "Configured"
                        : "Not Configured"}
                    </span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void loadStatus()}
                className="inline-flex items-center gap-gutter-xs rounded-md border border-light-outline-variant bg-light-surface-container-lowest px-gutter-md py-1.5 font-label text-label-md font-semibold text-light-on-surface transition-all hover:-translate-y-0.5 active:translate-y-0 dark:border-dark-outline-variant dark:bg-dark-surface-container-high dark:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  refresh
                </span>
                <span>Refresh</span>
              </button>
            </div>

            {state.kind === "error" && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-light-error/30 bg-light-error-container p-3 text-xs font-medium text-light-on-error-container dark:border-dark-error/40 dark:bg-dark-error-container dark:text-dark-on-error-container"
              >
                Backend unreachable: {state.message}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Public MCP Server Endpoint Dock (Exact Stitch Layout) */}
      <section>
        <div className="flex flex-col justify-between gap-gutter-lg rounded-xl bg-light-inverse-surface p-gutter-lg text-light-inverse-on-surface shadow-md dark:bg-dark-surface-container-low dark:text-dark-on-surface md:p-gutter-xl lg:flex-row lg:items-center">
          <div className="flex max-w-xl flex-col gap-gutter-xs">
            <div className="flex items-center gap-gutter-sm">
              <span
                className="material-symbols-outlined text-[22px] text-light-secondary-container dark:text-dark-secondary"
                aria-hidden="true"
              >
                terminal
              </span>
              <h2 className="font-headline text-headline-md font-semibold">
                Public MCP Server Endpoint
              </h2>
            </div>
            <p className="font-body text-body-md text-light-inverse-on-surface/80 dark:text-dark-on-surface-variant">
              Streamable HTTP transport protected by OAuth 2.1 (RS256 JWKS, PKCE S256, RFC 8707
              resource binding).
            </p>
          </div>

          <div className="flex w-full flex-col items-stretch gap-gutter-sm sm:flex-row sm:items-center lg:w-auto">
            <div className="flex items-center rounded-md border border-light-outline-variant/30 bg-light-surface-container-lowest/10 px-gutter-md py-3 dark:border-dark-outline-variant dark:bg-dark-surface-container">
              <code className="font-mono text-mono-md break-all select-all">{mcpEndpointUrl}</code>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyEndpoint()}
              className="inline-flex shrink-0 items-center justify-center gap-gutter-sm rounded-md bg-light-secondary px-gutter-lg py-3 font-label text-label-lg font-semibold text-light-on-secondary shadow-sm transition-all hover:-translate-y-0.5 active:translate-y-0 dark:bg-dark-secondary dark:text-dark-on-secondary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {copied ? "check" : "content_copy"}
              </span>
              <span>{copied ? "Copied!" : "Copy MCP URL"}</span>
            </button>

            <a
              href={`${REPOSITORY_URL}/blob/main/INSTALL.md`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-gutter-xs rounded-md px-gutter-md py-3 font-label text-label-lg font-semibold text-light-secondary-container hover:underline dark:text-dark-secondary"
            >
              <span>Install Guide</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_forward
              </span>
            </a>
          </div>
        </div>
      </section>

      {/* Tabbed AI Client Integrations (Exact Stitch Layout) */}
      <section id="integrations">
        <div className="mb-gutter-lg flex flex-col justify-between gap-gutter-md md:flex-row md:items-end">
          <div className="flex flex-col gap-gutter-xs">
            <h2 className="font-headline text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
              AI Client Integrations
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Connect your preferred assistant via remote Streamable HTTP MCP and OAuth 2.1.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.("integrations")}
            className="inline-flex items-center justify-center gap-gutter-sm self-start rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-gutter-lg py-2.5 font-label text-label-lg font-semibold text-light-on-surface shadow-sm transition-all hover:-translate-y-0.5 dark:border-dark-outline-variant dark:bg-dark-surface-container-low dark:text-dark-on-surface md:self-auto"
          >
            <span
              className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
              aria-hidden="true"
            >
              tune
            </span>
            <span>Open Config Generator</span>
          </button>
        </div>

        <div className="flex flex-col gap-gutter-md">
          <div
            role="tablist"
            aria-label="AI Client Integrations"
            className="inline-flex flex-wrap items-center gap-gutter-xs self-start rounded-full border border-light-outline-variant bg-light-surface-container p-1.5 dark:border-dark-outline-variant dark:bg-dark-surface-container"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-full px-gutter-lg py-2 font-label text-label-lg font-semibold transition-colors ${
                    selected
                      ? "bg-light-primary text-light-on-primary shadow-sm dark:bg-dark-primary dark:text-dark-on-primary"
                      : "text-light-on-surface-variant hover:text-light-on-surface dark:text-dark-on-surface-variant dark:hover:text-dark-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "chatgpt" && (
            <div
              role="tabpanel"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low"
            >
              <div className="grid grid-cols-1 items-center gap-gutter-lg md:grid-cols-12">
                <div className="flex flex-col gap-gutter-sm md:col-span-7">
                  <div className="flex items-center gap-gutter-sm">
                    <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                      ChatGPT Custom MCP Connector
                    </h3>
                    <span className="inline-flex items-center rounded-full bg-light-secondary-container px-2.5 py-0.5 font-label text-label-sm font-semibold text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
                      Live Verified
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Add as a Custom MCP Connector in ChatGPT Developer Mode with full OAuth 2.1 +
                    PKCE + CIMD dynamic client registration and native multi-file image uploads.
                  </p>
                </div>
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md font-mono text-mono-sm text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface md:col-span-5">
                  <div>Transport: Streamable HTTP</div>
                  <div>Auth: OAuth 2.1 + PKCE S256</div>
                  <div>Attachments: imageFile, imageFiles (≤20)</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "claude" && (
            <div
              role="tabpanel"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low"
            >
              <div className="grid grid-cols-1 items-center gap-gutter-lg md:grid-cols-12">
                <div className="flex flex-col gap-gutter-sm md:col-span-7">
                  <div className="flex items-center gap-gutter-sm">
                    <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Claude Desktop &amp; Claude Code
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-light-outline-variant bg-light-surface-container px-2.5 py-0.5 font-label text-label-sm font-semibold text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant">
                      OAuth 2.1 Compatible
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Connect via Claude Custom Connector or add the remote Streamable HTTP endpoint
                    directly in Claude Code CLI.
                  </p>
                </div>
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md font-mono text-mono-sm text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface md:col-span-5">
                  <div>claude mcp add linkedin-mcp \</div>
                  <div> --transport http \</div>
                  <div> {mcpEndpointUrl}</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "cursor" && (
            <div
              role="tabpanel"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low"
            >
              <div className="grid grid-cols-1 items-center gap-gutter-lg md:grid-cols-12">
                <div className="flex flex-col gap-gutter-sm md:col-span-7">
                  <div className="flex items-center gap-gutter-sm">
                    <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Cursor &amp; VS Code Remote MCP
                    </h3>
                    <span className="inline-flex items-center rounded-full border border-light-outline-variant bg-light-surface-container px-2.5 py-0.5 font-label text-label-sm font-semibold text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant">
                      OAuth 2.1 Compatible
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Drop the Streamable HTTP server entry into `.cursor/mcp.json` or
                    `.vscode/mcp.json` to draft release posts straight from your repo.
                  </p>
                </div>
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md font-mono text-mono-sm text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface md:col-span-5">
                  <div>&quot;linkedin-mcp&quot;: &#123;</div>
                  <div> &quot;type&quot;: &quot;http&quot;,</div>
                  <div> &quot;url&quot;: &quot;{mcpEndpointUrl}&quot;</div>
                  <div>&#125;</div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "gemini" && (
            <div
              role="tabpanel"
              className="rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low"
            >
              <div className="grid grid-cols-1 items-center gap-gutter-lg md:grid-cols-12">
                <div className="flex flex-col gap-gutter-sm md:col-span-7">
                  <div className="flex items-center gap-gutter-sm">
                    <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                      Gemini CLI &amp; Custom Agents
                    </h3>
                    <span className="inline-flex items-center rounded-full bg-light-secondary-container px-2.5 py-0.5 font-label text-label-sm font-semibold text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
                      Supported
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Compatible with Streamable HTTP MCP and REST OpenAPI schemas for autonomous
                    agent workflows with human approval gates.
                  </p>
                </div>
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-gutter-md font-mono text-mono-sm text-light-on-surface dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface md:col-span-5">
                  <div>Protocol: Streamable HTTP / OpenAPI</div>
                  <div>Resource: RFC 8707 Bound</div>
                  <div>Tokens: RS256 JWKS</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Product Capabilities (2x3 Grid — Exact Stitch Layout) */}
      <section id="capabilities" className="scroll-mt-[88px]">
        <div className="mb-gutter-lg flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
            Product Capabilities
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Built for daily LinkedIn publishing from AI chat while keeping credentials isolated and
            human controls explicit.
          </p>
        </div>

        <div className="grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: "chat_bubble",
              badge: "Live Verified",
              badgeLive: true,
              title: "Conversational Publishing",
              desc: "Draft, refine, and publish text and multi-image posts directly from AI chat with idempotency protection.",
            },
            {
              icon: "image",
              badge: "Live Verified",
              badgeLive: true,
              title: "Multi-Image & PDF Ingestion",
              desc: "Attach up to 20 ordered images per post, convert WebP to PNG, and convert multi-page PDFs to PNGs.",
            },
            {
              icon: "verified_user",
              badge: "Implemented",
              badgeLive: false,
              title: "Three Authorization Modes",
              desc: "Switch per account between Review Mode (default), Direct Publishing, or Draft-Only Mode.",
            },
            {
              icon: "schedule",
              badge: "Implemented",
              badgeLive: false,
              title: "Persistent Scheduling",
              desc: "Queue posts for future timestamps and inspect full publication history with LinkedIn URN receipts.",
            },
            {
              icon: "group",
              badge: "Implemented",
              badgeLive: false,
              title: "Multi-Account Isolation",
              desc: "Strict tenant scoping, one-click LinkedIn disconnect controls, and complete account deletion.",
            },
            {
              icon: "dns",
              badge: "MIT Open Source",
              badgeLive: false,
              title: "Self-Hostable Stack",
              desc: "Run on free cloud infrastructure or self-host with Docker, Node.js 22+, PostgreSQL, and S3/B2.",
            },
          ].map((item) => (
            <article
              key={item.title}
              className="flex h-full flex-col justify-between gap-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low"
            >
              <div className="flex flex-col gap-gutter-md">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-light-surface-variant text-light-primary dark:bg-dark-surface-variant dark:text-dark-primary">
                    <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                      {item.icon}
                    </span>
                  </span>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label text-label-sm font-semibold ${
                      item.badgeLive
                        ? "bg-light-secondary-container text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container"
                        : "border border-light-outline-variant bg-light-surface-container text-light-on-surface-variant dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface-variant"
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
                <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                  {item.title}
                </h3>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {item.desc}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* How It Works (Exact Stitch Layout) */}
      <section id="how-it-works" className="scroll-mt-[88px]">
        <div className="rounded-xl border border-light-outline-variant bg-light-surface-container-low p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container md:p-gutter-xl">
          <h2 className="mb-gutter-lg font-headline text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
            How It Works
          </h2>
          <div className="grid grid-cols-1 gap-gutter-lg md:grid-cols-3">
            <div className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-primary font-label text-label-lg font-semibold text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary">
                1
              </span>
              <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                Connect LinkedIn
              </h3>
              <p className="font-body text-body-md text-balance text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Sign in and authorize via official LinkedIn OAuth 2.0. Tokens stay encrypted
                server-side.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-primary font-label text-label-lg font-semibold text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary">
                2
              </span>
              <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                Authorize AI Client
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Add the MCP endpoint in ChatGPT, Claude, Cursor, or Gemini CLI and complete PKCE
                consent.
              </p>
            </div>

            <div className="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-light-secondary font-label text-label-lg font-semibold text-light-on-secondary dark:bg-dark-secondary dark:text-dark-on-secondary">
                3
              </span>
              <h3 className="font-headline text-title-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                Create, Approve &amp; Publish
              </h3>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Draft posts and images in chat under Review Mode (default), Direct Mode, or
                Draft-Only Mode.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Security & Privacy Architecture (Exact Stitch 3D Vault Split) */}
      <section id="security" className="scroll-mt-[88px]">
        <div className="grid grid-cols-1 items-center gap-gutter-xl rounded-xl border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg shadow-sm dark:border-dark-outline-variant dark:bg-dark-surface-container-low md:p-gutter-xl lg:grid-cols-12">
          <div className="lg:col-span-5">
            <img
              src="/images/security-diagram.png"
              alt="3D frosted glass security shield and cryptographic key core representing AES-256-GCM token encryption"
              className="h-[280px] w-full rounded-lg border border-light-outline-variant object-cover dark:border-dark-outline-variant"
            />
          </div>

          <div className="flex flex-col gap-gutter-md lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <h2 className="font-headline text-headline-lg font-semibold text-light-on-surface dark:text-dark-on-surface">
                Security &amp; Privacy Architecture
              </h2>
              <div className="flex items-center gap-gutter-md">
                <button
                  type="button"
                  onClick={() => onNavigate?.("privacy")}
                  className="font-label text-label-lg font-semibold text-light-primary hover:underline dark:text-dark-primary"
                >
                  Privacy Policy
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate?.("terms")}
                  className="font-label text-label-lg font-semibold text-light-primary hover:underline dark:text-dark-primary"
                >
                  Terms of Use
                </button>
              </div>
            </div>

            <ul className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2">
              {[
                "Official LinkedIn OAuth 2.0 / OIDC (no passwords or scraping).",
                "OAuth 2.1 + PKCE S256 + RS256 JWKS for MCP clients.",
                "AES-256-GCM encryption with per-user authenticated data.",
                "Strict tenant isolation, CSRF protection, and audit trails.",
              ].map((text) => (
                <li key={text} className="flex items-start gap-gutter-sm">
                  <span
                    className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-light-secondary dark:text-dark-secondary"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                  <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {text}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* FAQ & Hosting Notes (Exact Stitch Progressive Disclosure) */}
      <section id="faq">
        <div className="grid grid-cols-1 gap-gutter-lg lg:grid-cols-2">
          <div className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface dark:text-dark-on-surface">
              Frequently Asked Questions
            </h2>
            <div className="flex flex-col divide-y divide-light-outline-variant dark:divide-dark-outline-variant">
              <details className="group py-gutter-sm" open>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-gutter-sm font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <span>Does this require a paid OpenAI or Anthropic API key?</span>
                  <span
                    className="material-symbols-outlined text-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <p className="pt-gutter-xs font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No. Your connected AI assistant generates content and calls MCP tools directly.
                </p>
              </details>

              <details className="group py-gutter-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-gutter-sm font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <span>Can an AI publish without my permission?</span>
                  <span
                    className="material-symbols-outlined text-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <p className="pt-gutter-xs font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  New accounts default to Review Mode. AI clients cannot enable Direct Publishing
                  Mode—only you can toggle or revoke it from Account settings.
                </p>
              </details>

              <details className="group py-gutter-sm">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-gutter-sm font-body text-title-md font-semibold text-light-on-surface dark:text-dark-on-surface">
                  <span>Can I self-host this on my own server?</span>
                  <span
                    className="material-symbols-outlined text-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  >
                    expand_more
                  </span>
                </summary>
                <p className="pt-gutter-xs font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Yes. Clone the MIT-licensed repository and follow{" "}
                  <code className="font-mono text-mono-sm">INSTALL.md</code> using Node.js 22+ or
                  Docker Compose with PostgreSQL.
                </p>
              </details>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-md rounded-lg border border-light-outline-variant bg-light-surface-container-lowest p-gutter-lg dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
            <h2 className="font-headline text-headline-md font-semibold text-light-on-surface dark:text-dark-on-surface">
              Known Limitations &amp; Hosting Notes
            </h2>
            <ul className="flex flex-col gap-gutter-md">
              <li className="flex items-start gap-gutter-sm">
                <span
                  className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  info
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    ChatGPT Connector Tier:
                  </strong>{" "}
                  Direct custom remote MCP connectors require a supported ChatGPT workspace or
                  Developer Mode plan.
                </span>
              </li>
              <li className="flex items-start gap-gutter-sm">
                <span
                  className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  hourglass_top
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    Free-Tier Cold Starts:
                  </strong>{" "}
                  Hosted community service sleeps after 15 minutes of inactivity (~30–50s wake-up)
                  with per-user draft quotas.
                </span>
              </li>
              <li className="flex items-start gap-gutter-sm">
                <span
                  className="material-symbols-outlined mt-0.5 shrink-0 text-[20px] text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  visibility_off
                </span>
                <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <strong className="text-light-on-surface dark:text-dark-on-surface">
                    LinkedIn Read-Back:
                  </strong>{" "}
                  Standard <code className="font-mono text-mono-sm">w_member_social</code> allows
                  publishing without feed read-back verification.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}
