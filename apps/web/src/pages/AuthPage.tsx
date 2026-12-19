import { useEffect, useState, type FormEvent } from "react";
import type { AuthSessionResponse } from "@linkedin-mcp/shared";
import { getGoogleAuthStartUrl, loginUser, registerUser } from "../services/authApi.js";

interface AuthPageProps {
  onAuthenticated: (session: AuthSessionResponse) => void;
  googleSignInConfigured?: boolean;
}

export function AuthPage({ onAuthenticated, googleSignInConfigured = true }: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gErr = params.get("googleError");
    if (gErr) {
      setError(gErr);
    }
  }, []);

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

          {googleSignInConfigured && (
            <div className="mt-5 space-y-3 border-t border-light-outline-variant pt-5 dark:border-dark-outline-variant">
              <a
                href={getGoogleAuthStartUrl("signin")}
                className="flex w-full items-center justify-center gap-2.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest px-5 py-2.5 text-sm font-semibold text-light-on-surface shadow-xs transition-all hover:-translate-y-0.5 hover:bg-light-surface-container-low dark:border-dark-outline-variant dark:bg-dark-surface-container dark:text-dark-on-surface dark:hover:bg-dark-surface-container-high"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </a>
              <p className="text-center text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Google Sign-In provides instant verified onboarding. Email/password verification and
                recovery emails are currently limited by sandbox email delivery.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
