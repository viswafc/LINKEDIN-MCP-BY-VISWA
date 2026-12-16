import { useCallback, useEffect, useState } from "react";
import {
  APP_NAME,
  APP_TAGLINE,
  CURRENT_PHASE,
  PLANNED_CAPABILITIES,
  REPOSITORY_URL,
  SUPPORTED_CLIENT_TARGETS,
} from "@linkedin-mcp/shared";
import { StatusBadge } from "../components/StatusBadge.js";
import { fetchBackendStatus, type BackendConnectivityState } from "../services/systemApi.js";

type LoadState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; data: BackendConnectivityState };

export function LandingPage() {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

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

  return (
    <div className="space-y-10">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="neutral" label={CURRENT_PHASE} />
          <StatusBadge tone="warning" label="LinkedIn OAuth Not Connected (Phase 2)" />
        </div>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          {APP_NAME}
        </h1>
        <p className="mt-2 text-lg font-medium text-blue-700">{APP_TAGLINE}</p>
        <p className="mt-4 max-w-3xl text-sm leading-relaxed text-slate-600">
          An independent, chat-first, self-hostable Model Context Protocol (MCP) platform for
          authorized LinkedIn operations. This web interface serves only as a minimal control plane
          for onboarding, authorization, explicit publication approval, and account management.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href={REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            View GitHub Repository
          </a>
          <a
            href={`${REPOSITORY_URL}/tree/main/docs`}
            target="_blank"
            rel="noreferrer"
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700"
          >
            Project Documentation
          </a>
        </div>
      </section>

      <section id="status" className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Backend &amp; Infrastructure Status
          </h2>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:border-blue-600 hover:text-blue-700"
          >
            Refresh
          </button>
        </div>

        {state.kind === "loading" && (
          <p role="status" className="mt-4 text-sm text-slate-500">
            Checking backend API and PostgreSQL connectivity...
          </p>
        )}

        {state.kind === "error" && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
          >
            <p className="font-medium">Backend unreachable</p>
            <p className="mt-1 text-rose-700">{state.message}</p>
          </div>
        )}

        {state.kind === "ready" && (
          <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                API Server
              </dt>
              <dd className="mt-2">
                <StatusBadge
                  tone="success"
                  label={`Connected (v${state.data.systemInfo.version})`}
                />
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                PostgreSQL
              </dt>
              <dd className="mt-2">
                <StatusBadge
                  tone={state.data.readiness.checks.database === "up" ? "success" : "warning"}
                  label={
                    state.data.readiness.checks.database === "up"
                      ? "Ready"
                      : state.data.readiness.checks.database === "not_configured"
                        ? "Not Configured"
                        : "Unavailable"
                  }
                />
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                MCP Transport
              </dt>
              <dd className="mt-2">
                <StatusBadge
                  tone={state.data.systemInfo.mcp.enabled ? "neutral" : "warning"}
                  label={
                    state.data.systemInfo.mcp.enabled ? "Streamable HTTP (Local Dev)" : "Disabled"
                  }
                />
              </dd>
            </div>
            <div className="rounded-lg border border-slate-200 p-4">
              <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                LinkedIn Integration
              </dt>
              <dd className="mt-2">
                <StatusBadge tone="neutral" label="Not Yet Implemented" />
              </dd>
            </div>
          </dl>
        )}
      </section>

      <section id="clients" className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">Supported AI Integration Targets</h2>
        <p className="mt-1 text-sm text-slate-600">
          Designed to stay AI-provider independent via standard MCP Streamable HTTP and
          REST/OpenAPI.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {SUPPORTED_CLIENT_TARGETS.map((target) => (
            <div key={target.name} className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-medium text-slate-900">{target.name}</h3>
                <StatusBadge tone="neutral" label={target.status} />
              </div>
              <p className="mt-1 text-xs text-slate-600">{target.mode}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="security" className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">Privacy &amp; Security Guarantees</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Zero Token Exposure</h3>
            <p className="mt-1 text-xs text-slate-600">
              LinkedIn OAuth tokens are encrypted with AES-256-GCM at rest and never returned to
              browsers, AI assistants, or application logs.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold text-slate-900">Human-in-the-Loop Approval</h3>
            <p className="mt-1 text-xs text-slate-600">
              Every immediate or scheduled publication requires explicit human confirmation bound to
              the immutable content hash, account, visibility, and execution time.
            </p>
          </div>
        </div>
      </section>

      <section id="roadmap" className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">Planned Capabilities</h2>
        <p className="mt-1 text-sm text-slate-600">
          Upcoming capabilities are explicitly gated behind Phase 2–6 implementation and security
          verification.
        </p>
        <ul className="mt-4 divide-y divide-slate-200">
          {PLANNED_CAPABILITIES.map((item) => (
            <li key={item.name} className="flex items-center justify-between py-3 text-sm">
              <span className="font-medium text-slate-800">{item.name}</span>
              <StatusBadge tone="neutral" label={item.phase} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
