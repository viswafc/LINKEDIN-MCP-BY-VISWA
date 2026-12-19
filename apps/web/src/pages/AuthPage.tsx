import { useState, type FormEvent } from "react";
import type { AuthSessionResponse } from "@linkedin-mcp/shared";
import { loginUser, registerUser } from "../services/authApi.js";

interface AuthPageProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
}

export function AuthPage({ onAuthenticated }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session =
        mode === "login"
          ? await loginUser({ email, password })
          : await registerUser({ email, password, displayName });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    "mt-1 w-full rounded-lg border border-light-outline-variant bg-light-surface-container-lowest px-3.5 py-2.5 text-sm text-light-on-surface focus:border-light-primary focus:outline-none dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface dark:focus:border-dark-primary";

  return (
    <section className="stitch-card mx-auto max-w-4xl overflow-hidden rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-5 border-b border-light-outline-variant bg-light-surface-container-low p-6 dark:border-dark-outline-variant dark:bg-dark-surface-container lg:col-span-5 lg:border-b-0 lg:border-r lg:p-8">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-light-secondary-container px-3 py-1 text-xs font-semibold text-light-on-secondary-container dark:bg-dark-secondary-container dark:text-dark-on-secondary-container">
              <span className="h-2 w-2 rounded-full bg-light-secondary dark:bg-dark-secondary" />
              OAuth 2.1 + PKCE S256
            </span>
            <h1 className="font-headline text-2xl font-bold tracking-tight text-light-on-surface dark:text-dark-on-surface">
              Authorize once. Control every post.
            </h1>
            <p className="text-sm leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Credentials are encrypted with AES-256-GCM and never exposed to AI assistants. New
              accounts start in Review Mode.
            </p>
          </div>

          <img
            src="/images/security-shield.png"
            alt="3D security shield and cryptographic key core"
            className="h-44 w-full rounded-xl border border-light-outline-variant object-cover dark:border-dark-outline-variant"
          />

          <ul className="space-y-1.5 text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
            <li>Official LinkedIn OAuth 2.0 / OIDC</li>
            <li>RS256 JWKS &amp; RFC 8707 resource binding</li>
          </ul>
        </div>

        <div className="flex flex-col justify-center p-6 lg:col-span-7 lg:p-8">
          <div className="inline-flex gap-1.5 self-start rounded-full border border-light-outline-variant bg-light-surface-container p-1 dark:border-dark-outline-variant dark:bg-dark-surface-container">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                mode === "login"
                  ? "bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-variant hover:text-light-on-surface dark:text-dark-on-surface-variant"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                mode === "register"
                  ? "bg-light-primary text-light-on-primary dark:bg-dark-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-variant hover:text-light-on-surface dark:text-dark-on-surface-variant"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            {mode === "register" && (
              <div>
                <label
                  htmlFor="displayName"
                  className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface"
                >
                  Display Name
                </label>
                <input
                  id="displayName"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={inputCls}
                />
              </div>
            )}

            <div>
              <label
                htmlFor="email"
                className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Email Address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="block text-xs font-semibold text-light-on-surface dark:text-dark-on-surface"
              >
                Password {mode === "register" ? "(min 12 characters)" : ""}
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={mode === "register" ? 12 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={inputCls}
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-light-error/30 bg-light-error-container p-3 text-xs font-medium text-light-on-error-container dark:border-dark-error/40 dark:bg-dark-error-container dark:text-dark-on-error-container"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="stitch-btn-primary w-full rounded-full bg-light-primary px-5 py-2.5 text-sm font-semibold text-light-on-primary transition-all hover:-translate-y-0.5 hover:bg-light-primary-container disabled:opacity-50 dark:bg-dark-primary dark:text-dark-on-primary dark:hover:bg-dark-primary-container"
            >
              {submitting ? "Submitting..." : mode === "login" ? "Sign In" : "Register Account"}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
