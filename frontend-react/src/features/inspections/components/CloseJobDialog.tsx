import { useEffect, useState } from "react";
import {
  closeJob,
  JOB_DOC_CHECK_SHEET,
  JOB_DOC_SERVICE_REPORT,
  Job,
  JobAttachment,
  listJobAttachments,
  uploadJobAttachment,
} from "../services/jobs.api";

interface Props {
  jobNo: string;
  onCancel: () => void;
  onClosed: (job: Job) => void;
}

/**
 * Requested directly: when a job is closed, request the check sheet used on
 * board and the service report so they are saved with the job for future
 * use. They are requested, not forced: the paperwork isn't always to hand on
 * the day, so "Close without documents" is allowed and the job simply shows
 * them as missing in the Certificate Log until someone attaches them.
 */
export default function CloseJobDialog({ jobNo, onCancel, onClosed }: Props) {
  const [existing, setExisting] = useState<JobAttachment[] | null>(null);
  const [checkSheet, setCheckSheet] = useState<File | null>(null);
  const [report, setReport] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    listJobAttachments(jobNo).then(setExisting).catch(() => setExisting([]));
  }, [jobNo]);

  const haveCheckSheet = (existing || []).some((d) => d.label === JOB_DOC_CHECK_SHEET);
  const haveReport = (existing || []).some((d) => d.label === JOB_DOC_SERVICE_REPORT);
  const checkSheetReady = haveCheckSheet || !!checkSheet;
  const reportReady = haveReport || !!report;
  const complete = checkSheetReady && reportReady;
  const anyChosen = !!checkSheet || !!report;

  async function submit() {
    setBusy(true);
    setError("");
    try {
      // Upload first: if an upload fails the job stays open and the user can
      // retry, rather than closing a job whose documents didn't save.
      if (checkSheet) await uploadJobAttachment(jobNo, checkSheet, JOB_DOC_CHECK_SHEET);
      if (report) await uploadJobAttachment(jobNo, report, JOB_DOC_SERVICE_REPORT);
      const job = await closeJob(jobNo);
      onClosed(job);
    } catch (e: any) {
      setError(e?.response?.data?.detail || `Couldn't close ${jobNo} — check your connection and try again. Nothing was closed.`);
      setBusy(false);
    }
  }

  function slot(title: string, hint: string, have: boolean, file: File | null, set: (f: File | null) => void) {
    return (
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#243040" }}>{title}</div>
        <div style={{ fontSize: 11.5, color: "#6B7480", marginBottom: 4 }}>{hint}</div>
        {have && !file && <div style={{ fontSize: 12, color: "#2F6B2B", marginBottom: 4 }}>Already attached to this job.</div>}
        <input aria-label={title} type="file" disabled={busy} onChange={(e) => set(e.target.files?.[0] || null)} style={{ fontSize: 12.5 }} />
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-job-title"
      style={{ position: "fixed", inset: 0, background: "rgba(15,25,35,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}
    >
      <div style={{ background: "#fff", borderRadius: 10, maxWidth: 480, width: "92%", padding: 22, boxShadow: "0 10px 40px rgba(0,0,0,.3)" }}>
        <div id="close-job-title" style={{ fontWeight: 700, fontSize: 15, color: "#1F3B5C", marginBottom: 6 }}>Close {jobNo}</div>
        <p style={{ fontSize: 13, color: "#243040", lineHeight: 1.5, marginBottom: 14 }}>
          Please attach the check sheet used on board and the service report for this job (one set for the whole job, not
          for each certificate). They are saved with the job file so they can be viewed alongside its PO and scope later. No new certificates can be created under the job once it's closed; certificates
          already issued stay editable.
        </p>

        {slot("Check sheet used on board", "The completed check sheet from the inspection (PDF, photo or scan).", haveCheckSheet, checkSheet, setCheckSheet)}
        {slot("Service report", "The signed service report for this job.", haveReport, report, setReport)}

        {error && <div style={{ background: "#FBEEEC", border: "1px solid #B3382C", color: "#7A241B", borderRadius: 6, padding: "8px 12px", fontSize: 12, marginBottom: 12 }}>{error}</div>}

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
          <button onClick={onCancel} disabled={busy} style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #C9D1D8", background: "#fff", color: "#243040", fontSize: 13, cursor: "pointer" }}>
            Cancel
          </button>
          {!complete && (
            <button
              onClick={submit}
              disabled={busy || existing === null}
              style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #B4690E", background: "#fff", color: "#7A4A08", fontSize: 13, cursor: "pointer" }}
            >
              {busy ? "Closing..." : anyChosen ? "Save what I added & close" : "Close without documents"}
            </button>
          )}
          {complete && (
            <button
              autoFocus
              onClick={submit}
              disabled={busy || existing === null}
              style={{ padding: "8px 16px", borderRadius: 6, border: "none", background: "#4C7A3A", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer" }}
            >
              {busy ? "Closing..." : "Attach & close job"}
            </button>
          )}
        </div>
        {!complete && (
          <p style={{ fontSize: 11.5, color: "#7A5B1B", marginTop: 10 }}>
            Missing documents show against the job in the Certificate Log, where they can be added later.
          </p>
        )}
      </div>
    </div>
  );
}
