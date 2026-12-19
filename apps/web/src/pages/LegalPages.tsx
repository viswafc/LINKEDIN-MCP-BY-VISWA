import { REPOSITORY_URL } from "@linkedin-mcp/shared";

interface LegalPageProps {
  onBackHome: () => void;
}

export function PrivacyPolicyPage({ onBackHome }: LegalPageProps) {
  return (
    <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-10">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase dark:text-blue-400">
            Legal &amp; Data Handling
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Privacy Policy
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 dark:border-slate-700 dark:text-slate-200"
        >
          Back to Home
        </button>
      </div>

      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        LINKEDIN MCP BY VISWA is an independent, open-source Model Context Protocol (MCP) platform.
        It is not affiliated with, endorsed by, or sponsored by LinkedIn, Microsoft, OpenAI,
        Anthropic, or Google.
      </p>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          1. Information We Collect &amp; Store
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            <strong>Account Credentials:</strong> Email address, display name, and either an
            Argon2id password hash (plaintext passwords are never stored) or, when you choose
            Continue with Google, your verified Google OpenID Connect subject identifier (`sub`) and
            email using only `openid`, `email`, and `profile` scopes (Google Drive access is never
            requested for authentication).
          </li>
          <li>
            <strong>LinkedIn Authorization Data:</strong> LinkedIn member identifier (`sub`),
            profile name/email returned by OpenID Connect, granted OAuth scopes, and AES-256-GCM
            encrypted LinkedIn OAuth access tokens (plus refresh tokens if issued).
          </li>
          <li>
            <strong>Content &amp; Media:</strong> Post drafts, version history, human approval
            hashes, publication receipts, scheduled jobs, and uploaded images stored in private
            object storage.
          </li>
          <li>
            <strong>AI Client OAuth Grants:</strong> Registered OAuth 2.1 client metadata, granted
            scopes, and hashed refresh tokens for connected AI assistants.
          </li>
          <li>
            <strong>Security Audit Logs:</strong> Authentication, authorization, and publishing
            events with tokens and secrets redacted.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          2. How Credentials &amp; AI Access Are Handled
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          LinkedIn OAuth tokens are encrypted at rest with AES-256-GCM using authenticated
          additional data (user ID, linked account ID, key version) and are never returned to MCP
          clients or browser responses. AI clients receive scoped RS256 OAuth 2.1 access tokens
          bound to the MCP resource server.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          3. Infrastructure &amp; Third-Party Services
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          The hosted community instance uses Render (application compute), Neon (PostgreSQL),
          Backblaze B2 (private media object storage), Resend (transactional email when configured),
          and the official LinkedIn API. Self-hosted deployments use the infrastructure configured
          by their operator.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          4. Your Controls &amp; Data Deletion
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          You can disconnect your LinkedIn account (which deletes stored encrypted credentials and
          cancels pending schedules), revoke individual AI client grants, switch publishing modes
          (`REVIEW`, `DIRECT`, `DRAFT_ONLY`), or permanently delete your entire account from the
          Account page at any time.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          5. Security Reporting
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          Please review{" "}
          <a
            href={`${REPOSITORY_URL}/blob/main/SECURITY.md`}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-blue-700 underline dark:text-blue-400"
          >
            SECURITY.md
          </a>{" "}
          in the GitHub repository for responsible vulnerability disclosure instructions.
        </p>
      </section>
    </article>
  );
}

export function TermsOfUsePage({ onBackHome }: LegalPageProps) {
  return (
    <article className="mx-auto max-w-3xl space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-10">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <p className="text-xs font-semibold tracking-wider text-blue-700 uppercase dark:text-blue-400">
            Open-Source Service Terms
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
            Terms of Use
          </h1>
        </div>
        <button
          type="button"
          onClick={onBackHome}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-blue-600 dark:border-slate-700 dark:text-slate-200"
        >
          Back to Home
        </button>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          1. Independent Open-Source Software
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          LINKEDIN MCP BY VISWA is licensed under the{" "}
          <a
            href={`${REPOSITORY_URL}/blob/main/LICENSE`}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-blue-700 underline dark:text-blue-400"
          >
            MIT License
          </a>{" "}
          and provided &ldquo;AS IS&rdquo;, without warranty of any kind. It is an independent
          project and is not affiliated with LinkedIn, Microsoft, OpenAI, Anthropic, or Google.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          2. User Responsibilities &amp; Publishing Authorization
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-slate-600 dark:text-slate-300">
          <li>
            You are solely responsible for all content, images, and schedules published to LinkedIn
            through your account or authorized AI assistants.
          </li>
          <li>
            You must comply with the LinkedIn User Agreement, LinkedIn API Terms of Use, and the
            acceptable-use policies of your chosen AI client.
          </li>
          <li>
            Accounts default to <strong>Review Mode</strong> (per-post approval). Enabling{" "}
            <strong>Direct Publishing Mode</strong> explicitly authorizes connected AI clients with
            publishing scopes to publish on your behalf until you revoke it.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          3. Hosted Free-Tier Availability &amp; Quotas
        </h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          The public hosted instance runs on free-tier cloud infrastructure and is subject to cold
          starts, usage quotas (drafts, media assets, storage size, active schedules, rate limits),
          and maintenance windows. Uninterrupted availability is not guaranteed; for dedicated SLAs,
          self-host the repository on your own infrastructure.
        </p>
      </section>
    </article>
  );
}
