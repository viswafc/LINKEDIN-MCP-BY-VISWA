import { useEffect, useState } from "react";
import { StatusBadge } from "../components/StatusBadge.js";
import {
  fetchGeneratedClientConfig,
  fetchIntegrationsCatalog,
  type GeneratedClientConfig,
  type IntegrationsCatalog,
} from "../services/systemApi.js";

export function IntegrationsPage() {
  const [catalog, setCatalog] = useState<IntegrationsCatalog | null>(null);
  const [selectedClient, setSelectedClient] = useState("cursor");
  const [customBaseUrl, setCustomBaseUrl] = useState("");
  const [generated, setGenerated] = useState<GeneratedClientConfig | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchIntegrationsCatalog(controller.signal)
      .then((res) => setCatalog(res))
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to load integrations catalog");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    void fetchGeneratedClientConfig(selectedClient, customBaseUrl || undefined)
      .then((res) => setGenerated(res))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to generate config snippet"),
      );
  }, [selectedClient, customBaseUrl]);

  async function handleCopy() {
    if (!generated) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(generated.configSnippet, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard permission unavailable in this browser.");
    }
  }

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
          AI Platform Integrations &amp; Config Generator
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Generate verified local MCP and OpenAPI client configurations. Consumer web platforms
          require public HTTPS deployment and are explicitly separated from local developer tools.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
          >
            {error}
          </div>
        )}

        {!catalog ? (
          <div role="status" className="mt-4 space-y-2 animate-pulse">
            <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-24 rounded bg-slate-100 dark:bg-slate-800/70" />
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="client-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Target AI Client
                </label>
                <select
                  id="client-select"
                  value={selectedClient}
                  onChange={(e) => setSelectedClient(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {catalog.platforms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.platform} — {p.surface}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="base-url-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Server Base URL Override (optional)
                </label>
                <input
                  id="base-url-input"
                  type="url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="http://127.0.0.1:3000"
                  className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {generated && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {generated.platform} —{" "}
                      <code className="text-xs font-mono text-blue-700 dark:text-blue-400">
                        {generated.targetFile}
                      </code>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge
                      tone={generated.remoteHttpsRequired ? "warning" : "success"}
                      label={
                        generated.remoteHttpsRequired ? "Public HTTPS Required" : "Local Ready"
                      }
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      {copied ? "Copied" : "Copy JSON"}
                    </button>
                  </div>
                </div>
                <pre className="mt-3 overflow-x-auto rounded-md bg-slate-900 p-3 text-xs text-slate-100">
                  {JSON.stringify(generated.configSnippet, null, 2)}
                </pre>
                <div className="mt-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Troubleshooting Checklist
                  </p>
                  <ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-slate-600 dark:text-slate-300">
                    {generated.troubleshooting.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {catalog.platforms.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-slate-200 p-4 dark:border-slate-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.platform}
                    </h2>
                    <StatusBadge
                      tone={
                        item.verificationStatus === "VERIFIED_LOCAL_PROTOCOL"
                          ? "success"
                          : "warning"
                      }
                      label={
                        item.verificationStatus === "VERIFIED_LOCAL_PROTOCOL"
                          ? "Verified Local"
                          : "Needs Public HTTPS"
                      }
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {item.surface} · {item.transport}
                  </p>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {item.accountTierNote}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
