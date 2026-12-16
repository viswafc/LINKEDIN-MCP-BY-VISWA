import { useCallback, useEffect, useState } from "react";
import type {
  DraftSummaryDto,
  LinkedAccountSummary,
  MediaAssetSummaryDto,
  MediaType,
  ScheduledPublicationSummaryDto,
} from "@linkedin-mcp/shared";
import { StatusBadge } from "../components/StatusBadge.js";
import { listLinkedInAccounts } from "../services/authApi.js";
import {
  cancelSchedule,
  completeMediaUpload,
  createApproval,
  getContentCalendar,
  initializeMediaUpload,
  listDrafts,
  listMediaAssets,
  reschedulePost,
  schedulePost,
} from "../services/publishingApi.js";

interface CalendarAndMediaPageProps {
  csrfToken: string;
}

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
];

function toLocalDateTimeInput(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function scheduleStatusTone(
  status: ScheduledPublicationSummaryDto["status"],
): "success" | "warning" | "neutral" {
  if (status === "COMPLETED") return "success";
  if (status === "FAILED" || status === "CANCELLED") return "warning";
  return "neutral";
}

async function computeFileSha256(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function CalendarAndMediaPage({ csrfToken }: CalendarAndMediaPageProps) {
  const [accounts, setAccounts] = useState<LinkedAccountSummary[]>([]);
  const [drafts, setDrafts] = useState<DraftSummaryDto[]>([]);
  const [schedules, setSchedules] = useState<ScheduledPublicationSummaryDto[]>([]);
  const [publishedCount, setPublishedCount] = useState(0);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [calendarView, setCalendarView] = useState<"week" | "month">("week");
  const [selectedDraftId, setSelectedDraftId] = useState("");
  const [scheduledLocalDate, setScheduledLocalDate] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 2 * 60 * 60_000)),
  );
  const [timezone, setTimezone] = useState<string>(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  });
  const [confirmScheduleModal, setConfirmScheduleModal] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState<ScheduledPublicationSummaryDto | null>(
    null,
  );
  const [rescheduleLocalDate, setRescheduleLocalDate] = useState("");
  const [rescheduleTz, setRescheduleTz] = useState("UTC");
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  // Media form state
  const [mediaAccountId, setMediaAccountId] = useState("");
  const [mediaType, setMediaType] = useState<MediaType>("IMAGE");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accts, draftList, cal, media] = await Promise.all([
        listLinkedInAccounts(),
        listDrafts("ACTIVE"),
        getContentCalendar(),
        listMediaAssets(),
      ]);
      setAccounts(accts);
      setDrafts(draftList);
      setSchedules(cal.schedules);
      setPublishedCount(cal.publishedCount);
      setMediaAssets(media);
      if (!selectedDraftId && draftList.length > 0) setSelectedDraftId(draftList[0]!.id);
      if (!mediaAccountId && accts.length > 0) setMediaAccountId(accts[0]!.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load calendar and media workspace");
    } finally {
      setLoading(false);
    }
  }, [selectedDraftId, mediaAccountId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleConfirmSchedule() {
    const draft = drafts.find((d) => d.id === selectedDraftId);
    if (!draft || !draft.currentVersionId) {
      setError("Select an active draft before scheduling.");
      return;
    }
    const utcIso = new Date(scheduledLocalDate).toISOString();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const approval = await createApproval(csrfToken, draft.id, draft.currentVersionId, {
        intendedScheduledForUtc: utcIso,
        intendedTimezone: timezone,
      });
      await schedulePost(csrfToken, {
        approvalId: approval.id,
        scheduledForUtc: utcIso,
        timezone,
      });
      setConfirmScheduleModal(false);
      setNotice("Scheduled publication queued with durable human execution-time approval.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to schedule publication");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmReschedule() {
    if (!rescheduleTarget) return;
    const utcIso = new Date(rescheduleLocalDate).toISOString();
    setBusy(true);
    setError(null);
    try {
      const approval = await createApproval(
        csrfToken,
        rescheduleTarget.draftId,
        rescheduleTarget.draftVersionId,
        {
          intendedScheduledForUtc: utcIso,
          intendedTimezone: rescheduleTz,
        },
      );
      await reschedulePost(csrfToken, rescheduleTarget.id, {
        approvalId: approval.id,
        scheduledForUtc: utcIso,
        timezone: rescheduleTz,
      });
      setRescheduleTarget(null);
      setNotice("Rescheduled with fresh human approval; prior approval revoked.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reschedule post");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(scheduleId: string) {
    setBusy(true);
    setError(null);
    try {
      await cancelSchedule(csrfToken, scheduleId);
      setConfirmCancelId(null);
      setNotice("Scheduled publication cancelled and approval revoked.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel schedule");
    } finally {
      setBusy(false);
    }
  }

  async function handleMediaUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!mediaAccountId || !selectedFile) {
      setError("Select a LinkedIn account and local media file first.");
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    setUploadProgress(25);
    try {
      const sha256 = await computeFileSha256(selectedFile);
      setUploadProgress(60);
      const init = await initializeMediaUpload(csrfToken, {
        linkedAccountId: mediaAccountId,
        mediaType,
        mimeType: selectedFile.type || "application/octet-stream",
        fileName: selectedFile.name,
        fileSizeBytes: selectedFile.size,
        sha256,
      });
      setUploadProgress(85);
      await completeMediaUpload(csrfToken, init.asset.id);
      setUploadProgress(100);
      setSelectedFile(null);
      setNotice(`Registered mocked media asset "${init.asset.fileName}" cleanly.`);
      await loadAll();
    } catch (err) {
      setUploadProgress(0);
      setError(err instanceof Error ? err.message : "Media registration failed");
    } finally {
      setBusy(false);
    }
  }

  const now = new Date();
  const visibleWindowDays = calendarView === "week" ? 7 : 30;
  const horizonMs = now.getTime() + visibleWindowDays * 24 * 60 * 60_000;
  const filteredSchedules = schedules.filter((s) => {
    const ts = new Date(s.scheduledForUtc).getTime();
    return ts <= horizonMs;
  });

  return (
    <div className="space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}

      {/* Scheduling Composer */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
              Persistent Scheduling Calendar
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Schedule drafts with explicit human execution-time approval. Real external publishing
              stays disabled until approved. Published total: {publishedCount}.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setCalendarView("week")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                calendarView === "week"
                  ? "bg-blue-700 text-white"
                  : "border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              7-Day Week View
            </button>
            <button
              type="button"
              onClick={() => setCalendarView("month")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                calendarView === "month"
                  ? "bg-blue-700 text-white"
                  : "border border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              30-Day Month View
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label
              htmlFor="sched-draft"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Draft to Schedule
            </label>
            <select
              id="sched-draft"
              value={selectedDraftId}
              onChange={(e) => setSelectedDraftId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {drafts.length === 0 && <option value="">No active drafts available</option>}
              {drafts.map((d) => (
                <option key={d.id} value={d.id}>
                  v{d.versionCount}: {(d.currentVersion?.text ?? "").slice(0, 50)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="sched-time"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Execution Time
            </label>
            <input
              id="sched-time"
              type="datetime-local"
              value={scheduledLocalDate}
              onChange={(e) => setScheduledLocalDate(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
          <div>
            <label
              htmlFor="sched-tz"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              IANA Timezone
            </label>
            <select
              id="sched-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {Array.from(new Set([timezone, ...COMMON_TIMEZONES])).map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          <button
            type="button"
            disabled={busy || !selectedDraftId}
            onClick={() => setConfirmScheduleModal(true)}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            Approve &amp; Schedule Post
          </button>
        </div>

        {/* Upcoming Queue */}
        <div className="mt-6">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Scheduled Queue ({calendarView === "week" ? "Next 7 Days" : "Next 30 Days"})
          </h2>
          {loading ? (
            <div
              role="status"
              className="mt-3 h-16 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
            />
          ) : filteredSchedules.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
              No scheduled publications in this window.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
              {filteredSchedules.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge tone={scheduleStatusTone(item.status)} label={item.status} />
                      <span className="font-medium text-slate-900 dark:text-white">
                        {new Date(item.scheduledForUtc).toLocaleString()} ({item.timezone})
                      </span>
                    </div>
                    {item.lastErrorMessage && (
                      <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                        Recovery Note: {item.lastErrorMessage}
                      </p>
                    )}
                  </div>
                  {item.status === "SCHEDULED" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRescheduleTarget(item);
                          setRescheduleLocalDate(
                            toLocalDateTimeInput(new Date(item.scheduledForUtc)),
                          );
                          setRescheduleTz(item.timezone);
                        }}
                        className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-blue-600 dark:border-slate-700 dark:text-slate-200"
                      >
                        Reschedule
                      </button>
                      {confirmCancelId === item.id ? (
                        <button
                          type="button"
                          onClick={() => void handleCancel(item.id)}
                          className="rounded-md bg-rose-700 px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Confirm Cancel
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(item.id)}
                          className="rounded-md border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 dark:border-rose-800 dark:text-rose-300"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Media Library */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
          Media Library (Mocked Pipeline Verification)
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
          Validate image, video, and PDF document metadata locally. Real external LinkedIn uploads
          are disabled in non-live environments.
        </p>

        <form onSubmit={handleMediaUpload} className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="media-account"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              LinkedIn Account
            </label>
            <select
              id="media-account"
              value={mediaAccountId}
              onChange={(e) => setMediaAccountId(e.target.value)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName ?? a.providerSubject}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="media-type"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Media Type
            </label>
            <select
              id="media-type"
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as MediaType)}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="IMAGE">Image (JPEG/PNG/GIF, max 10MB)</option>
              <option value="VIDEO">Video (MP4, max 200MB)</option>
              <option value="DOCUMENT">Document (PDF, max 100MB)</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="media-file"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Select Local File
            </label>
            <input
              id="media-file"
              type="file"
              onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-xs text-slate-600 dark:text-slate-300"
            />
          </div>
          <div className="sm:col-span-3 flex items-center gap-4">
            <button
              type="submit"
              disabled={busy || !selectedFile}
              className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              Register Media Asset
            </button>
            {uploadProgress > 0 && (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                Pipeline progress: {uploadProgress}%
              </span>
            )}
          </div>
        </form>

        <ul className="mt-6 divide-y divide-slate-200 dark:divide-slate-800">
          {mediaAssets.length === 0 ? (
            <li className="py-3 text-sm text-slate-500 dark:text-slate-400">
              No media assets registered yet.
            </li>
          ) : (
            mediaAssets.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <span className="font-medium text-slate-900 dark:text-white">{m.fileName}</span>
                  <span className="ml-2 text-xs text-slate-500">
                    ({m.mediaType} · {Math.round(m.fileSizeBytes / 1024)} KB)
                  </span>
                </div>
                <StatusBadge tone={m.status === "READY" ? "success" : "neutral"} label={m.status} />
              </li>
            ))
          )}
        </ul>
      </section>

      {/* Schedule Confirmation Modal */}
      {confirmScheduleModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sched-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h2
              id="sched-confirm-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Confirm Durable Scheduled Publication Approval
            </h2>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              Approving locks exact draft content, destination account, visibility, and target time
              ({timezone}). Any later edit invalidates this approval.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmScheduleModal(false)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmSchedule()}
                className="rounded-md bg-blue-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
              >
                Confirm &amp; Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="resched-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <h2
              id="resched-title"
              className="text-base font-semibold text-slate-900 dark:text-white"
            >
              Approve New Execution Time
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Rescheduling revokes the prior human approval and issues a fresh approval for the new
              timestamp.
            </p>
            <div className="mt-4 space-y-3">
              <input
                type="datetime-local"
                aria-label="New execution time"
                value={rescheduleLocalDate}
                onChange={(e) => setRescheduleLocalDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <select
                aria-label="New timezone"
                value={rescheduleTz}
                onChange={(e) => setRescheduleTz(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {Array.from(new Set([rescheduleTz, ...COMMON_TIMEZONES])).map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmReschedule()}
                className="rounded-md bg-blue-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-800"
              >
                Approve &amp; Reschedule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
