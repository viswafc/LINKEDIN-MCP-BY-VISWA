import { useCallback, useEffect, useState } from "react";
import {
  LINKEDIN_POST_MAX_LENGTH,
  type ApprovalSummaryDto,
  type DraftSummaryDto,
  type DraftVersionDto,
  type LinkedAccountSummary,
  type PostVisibility,
  type PreviewResponseDto,
  type PublicationSummaryDto,
} from "@linkedin-mcp/shared";
import { StatusBadge } from "../components/StatusBadge.js";
import { listLinkedInAccounts } from "../services/authApi.js";
import {
  createApproval,
  createDraft,
  deleteOrArchiveDraft,
  listDrafts,
  listDraftVersions,
  listPublications,
  previewDraft,
  publishApprovedPost,
  revokeApproval,
  updateDraft,
} from "../services/publishingApi.js";

interface PublishingPageProps {
  csrfToken: string;
}

export function PublishingPage({ csrfToken }: PublishingPageProps) {
  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [drafts, setDrafts] = useState<DraftSummaryDto[]>([]);
  const [publications, setPublications] = useState<PublicationSummaryDto[]>([]);
  const [selectedDraft, setSelectedDraft] = useState<DraftSummaryDto | null>(null);
  const [versions, setVersions] = useState<DraftVersionDto[]>([]);

  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [text, setText] = useState("");
  const [visibility, setVisibility] = useState<PostVisibility>("PUBLIC");
  const [dirty, setDirty] = useState(false);

  const [preview, setPreview] = useState<PreviewResponseDto | null>(null);
  const [approval, setApproval] = useState<ApprovalSummaryDto | null>(null);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [latestPublication, setLatestPublication] = useState<PublicationSummaryDto | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [accts, draftList, pubList] = await Promise.all([
        listLinkedInAccounts(),
        listDrafts("ACTIVE"),
        listPublications(),
      ]);
      setAccounts(accts);
      setDrafts(draftList);
      setPublications(pubList);
      if (!selectedAccountId && accts.length > 0) {
        setSelectedAccountId(accts[0]!.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load publishing workspace");
    }
  }, [selectedAccountId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function selectDraft(draft: DraftSummaryDto) {
    if (dirty && !window.confirm("Discard unsaved changes to the current draft?")) return;
    setSelectedDraft(draft);
    setSelectedAccountId(draft.linkedAccountId);
    setText(draft.currentVersion?.text ?? "");
    setVisibility(draft.currentVersion?.visibility ?? "PUBLIC");
    setDirty(false);
    setPreview(null);
    setApproval(null);
    try {
      setVersions(await listDraftVersions(draft.id));
    } catch {
      setVersions([]);
    }
  }

  function startNewDraft() {
    if (dirty && !window.confirm("Discard unsaved changes?")) return;
    setSelectedDraft(null);
    setText("");
    setVisibility("PUBLIC");
    setDirty(false);
    setPreview(null);
    setApproval(null);
    setVersions([]);
  }

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAccountId) {
      setError("Connect a LinkedIn account before creating drafts.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = selectedDraft
        ? await updateDraft(csrfToken, selectedDraft.id, {
            linkedAccountId: selectedAccountId,
            text,
            visibility,
            expectedVersionCount: selectedDraft.versionCount,
          })
        : await createDraft(csrfToken, { linkedAccountId: selectedAccountId, text, visibility });

      setSelectedDraft(saved);
      setDirty(false);
      setPreview(null);
      setApproval(null);
      setNotice(`Saved draft version ${saved.versionCount}.`);
      setVersions(await listDraftVersions(saved.id));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save draft");
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    if (!selectedDraft) return;
    setBusy(true);
    setError(null);
    try {
      const p = await previewDraft(csrfToken, selectedDraft.id);
      setPreview(p);
      setApproval(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate preview");
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveAndPublish() {
    if (!selectedDraft || !preview) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const createdApproval = await createApproval(
        csrfToken,
        selectedDraft.id,
        preview.draftVersionId,
      );
      setApproval(createdApproval);
      const idempotencyKey = `web-${createdApproval.id}-${crypto.randomUUID()}`;
      const pub = await publishApprovedPost(csrfToken, createdApproval.id, idempotencyKey);
      setLatestPublication(pub);
      setShowApprovalDialog(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publication failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeApproval() {
    if (!approval) return;
    setBusy(true);
    setError(null);
    try {
      const revoked = await revokeApproval(csrfToken, approval.id);
      setApproval(revoked);
      setNotice("Pending approval revoked.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke approval");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchive(draftId: string) {
    setBusy(true);
    setError(null);
    try {
      await deleteOrArchiveDraft(csrfToken, draftId, true);
      if (selectedDraft?.id === draftId) startNewDraft();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to archive draft");
    } finally {
      setBusy(false);
    }
  }

  const charCount = Array.from(text).length;

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800"
        >
          {notice}
        </div>
      )}

      {latestPublication && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Latest Publication Result</h2>
            <StatusBadge
              tone={
                latestPublication.status === "PUBLISHED"
                  ? "success"
                  : latestPublication.status === "OUTCOME_UNKNOWN"
                    ? "warning"
                    : "error"
              }
              label={latestPublication.status}
            />
          </div>
          {latestPublication.status === "OUTCOME_UNKNOWN" && (
            <p className="mt-2 text-sm text-amber-800">
              Outcome is uncertain. Do NOT submit this post again until you manually confirm on
              LinkedIn whether it was created.
            </p>
          )}
          {latestPublication.providerPostId && (
            <p className="mt-2 text-xs text-slate-600">
              Provider Post ID: <code>{latestPublication.providerPostId}</code>
            </p>
          )}
          {latestPublication.safeErrorMessage && (
            <p className="mt-2 text-sm text-rose-700">{latestPublication.safeErrorMessage}</p>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Drafts</h2>
            <button
              type="button"
              onClick={startNewDraft}
              className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
            >
              New Draft
            </button>
          </div>
          {drafts.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No active drafts yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {drafts.map((d) => (
                <li key={d.id} className="flex items-center justify-between py-2.5 text-sm">
                  <button
                    type="button"
                    onClick={() => void selectDraft(d)}
                    className="truncate text-left font-medium text-slate-800 hover:text-blue-700"
                  >
                    {d.currentVersion?.text.slice(0, 40) || "(empty draft)"} · v{d.versionCount}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleArchive(d.id)}
                    className="ml-2 text-xs text-slate-500 hover:text-rose-700"
                  >
                    Archive
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
          <h2 className="text-base font-semibold text-slate-900">
            {selectedDraft
              ? `Edit Draft (v${selectedDraft.versionCount})`
              : "Create LinkedIn Draft"}
          </h2>

          <form onSubmit={handleSaveDraft} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="account-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Destination LinkedIn Account
                </label>
                <select
                  id="account-select"
                  value={selectedAccountId}
                  onChange={(e) => {
                    setSelectedAccountId(e.target.value);
                    setDirty(true);
                    setPreview(null);
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {accounts.length === 0 && <option value="">No connected account</option>}
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.displayName ?? a.providerSubject} ({a.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="visibility-select"
                  className="block text-xs font-medium text-slate-700"
                >
                  Visibility
                </label>
                <select
                  id="visibility-select"
                  value={visibility}
                  onChange={(e) => {
                    setVisibility(e.target.value as PostVisibility);
                    setDirty(true);
                    setPreview(null);
                  }}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PUBLIC">PUBLIC</option>
                  <option value="CONNECTIONS">CONNECTIONS</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="post-editor" className="block text-xs font-medium text-slate-700">
                  Post Text
                </label>
                <span
                  className={`text-xs ${charCount > LINKEDIN_POST_MAX_LENGTH ? "font-semibold text-rose-700" : "text-slate-500"}`}
                >
                  {charCount} / {LINKEDIN_POST_MAX_LENGTH}
                </span>
              </div>
              <textarea
                id="post-editor"
                rows={6}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setDirty(true);
                  setPreview(null);
                }}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                placeholder="Write your LinkedIn post..."
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={busy}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Save Draft
              </button>
              <button
                type="button"
                disabled={busy || !selectedDraft || dirty}
                onClick={() => void handlePreview()}
                className="rounded-md border border-blue-700 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50"
              >
                Generate Exact Preview
              </button>
            </div>
          </form>

          {versions.length > 0 && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Immutable Version History
              </h3>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {versions.map((v) => (
                  <li key={v.id}>
                    v{v.versionNumber} · {v.visibility} · {new Date(v.createdAt).toLocaleString()}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {preview && (
        <section className="rounded-xl border border-blue-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Exact Publication Preview (v{preview.versionNumber})
            </h2>
            <StatusBadge tone="warning" label="Unpublished Preview" />
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Destination: {preview.destinationAccount.displayName ?? preview.destinationAccount.id} ·
            Visibility: {preview.visibility} · Characters: {preview.characterCount}
          </p>
          <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900">
            {preview.text}
          </pre>
          {preview.validation.errors.length > 0 && (
            <p className="mt-2 text-sm text-rose-700">{preview.validation.errors.join(" ")}</p>
          )}
          {preview.validation.warnings.length > 0 && (
            <p className="mt-2 text-sm text-amber-800">{preview.validation.warnings.join(" ")}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!preview.validation.valid || !preview.validation.accountReady}
              onClick={() => setShowApprovalDialog(true)}
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Review &amp; Approve Publication
            </button>
            {approval && approval.status === "PENDING" && (
              <button
                type="button"
                onClick={() => void handleRevokeApproval()}
                className="rounded-md border border-rose-300 px-3 py-2 text-sm font-medium text-rose-700"
              >
                Revoke Approval
              </button>
            )}
          </div>
        </section>
      )}

      {showApprovalDialog && preview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="approval-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h2 id="approval-dialog-title" className="text-lg font-semibold text-slate-900">
              Confirm LinkedIn Publication
            </h2>
            <p className="mt-2 text-sm text-amber-800">
              This will publish a real post to your selected LinkedIn account immediately. Other
              LinkedIn users may see it according to the selected visibility ({preview.visibility}).
            </p>
            <p className="mt-2 text-xs text-slate-600">
              Account: {preview.destinationAccount.displayName ?? preview.destinationAccount.id}
            </p>
            <pre className="mt-3 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900">
              {preview.text}
            </pre>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowApprovalDialog(false)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleApproveAndPublish()}
                className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                Publish this exact post to the selected LinkedIn account
              </button>
            </div>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Publication History</h2>
        {publications.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No publications recorded yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200">
            {publications.map((pub) => (
              <li key={pub.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    {pub.approvedText.slice(0, 80)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {pub.visibility} · {new Date(pub.createdAt).toLocaleString()}
                    {pub.providerPostId ? ` · ID: ${pub.providerPostId}` : ""}
                  </p>
                </div>
                <StatusBadge
                  tone={
                    pub.status === "PUBLISHED"
                      ? "success"
                      : pub.status === "OUTCOME_UNKNOWN"
                        ? "warning"
                        : "error"
                  }
                  label={pub.status}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
