import { useEffect, useState } from "react";
import {
  deleteJobAttachment,
  downloadJobAttachment,
  JOB_DOC_CHECK_SHEET,
  JOB_DOC_LABELS,
  JOB_DOC_SERVICE_REPORT,
  JobAttachment,
  listJobAttachments,
  uploadJobAttachment,
} from "../services/jobs.api";

interface Props {
  jobNo: string;
  canEdit: boolean;
  // Called after a document is added or removed, so a page showing this
  // job's "missing documents" flag can refresh it.
  onChanged?: () => void;
}

/**
 * The "documents missing" flag shown beside a job wherever the job is listed.
 * Documents are requested when a job is closed but never enforced: a job with
 * either one missing is simply flagged here until someone attaches it.
 */
export function JobDocStatus({ job }: { job: { has_check_sheet: boolean; has_service_report: boolean } }) {
  const missing = [!job.has_check_sheet && "check sheet", !job.has_service_report && "service report"].filter(Boolean) as string[];
  if (missing.length === 0) {
    return <span style={{ background: "var(--insp-green-light)", color: "#2F5A22", borderRadius: 10, padding: "2px 9px", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>Documents complete</span>;
  }
  return <span style={{ background: "var(--insp-amber-light)", color: "#7A4A08", borderRadius: 10, padding: "2px 9px", fontSize: 10.5, fontWeight: 700, whiteSpace: "nowrap" }}>Missing: {missing.join(" and ")}</span>;
}

export function formatDocSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Requested directly: keep the check sheet used on board and the service
 * report with the job, so they can be viewed alongside that job's scope.
 * Shown under each job in the Certificate Log; works for open and closed
 * jobs alike (the paperwork often arrives after the job is closed).
 */
export default function JobDocuments({ jobNo, canEdit, onChanged }: Props) {
  const [docs, setDocs] = useState<JobAttachment[] | null>(null);
  const [label, setLabel] = useState<string>(JOB_DOC_CHECK_SHEET);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inputKey, setInputKey] = useState(0);

  function load() {
    listJobAttachments(jobNo)
      .then(setDocs)
      .catch((e) => setError(e?.response?.data?.detail || "Couldn't load this job's documents."));
  }
  useEffect(load, [jobNo]);

  async function handleUpload() {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await uploadJobAttachment(jobNo, file, label);
      setFile(null);
      setInputKey((k) => k + 1);
      load();
      onChanged?.();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Couldn't upload the file.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(d: JobAttachment) {
    if (!window.confirm(`Remove ${d.original_filename} from ${jobNo}?`)) return;
    try {
      await deleteJobAttachment(jobNo, d.id);
      setDocs((prev) => (prev || []).filter((x) => x.id !== d.id));
      onChanged?.();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Couldn't remove the file.");
    }
  }

  const hasCheckSheet = (docs || []).some((d) => d.label === JOB_DOC_CHECK_SHEET);
  const hasReport = (docs || []).some((d) => d.label === JOB_DOC_SERVICE_REPORT);

  return (
    <div style={{ margin: "4px 12px 10px 28px", padding: "8px 12px", background: "#fff", border: "1px solid #DCE1E5", borderRadius: 6, fontSize: 12 }}>
      <div style={{ fontWeight: 700, color: "var(--insp-navy)", marginBottom: 4 }}>Job documents</div>

      {error && <div style={{ color: "#7A241B", marginBottom: 6 }}>{error}</div>}
      {docs === null && !error && <div style={{ color: "var(--insp-muted)" }}>Loading...</div>}

      {docs !== null && (
        <>
          {(!hasCheckSheet || !hasReport) && (
            <div style={{ color: "#7A5B1B", marginBottom: 6 }}>
              Missing: {[!hasCheckSheet && "check sheet used on board", !hasReport && "service report"].filter(Boolean).join(" and ")}.
            </div>
          )}
          {docs.length === 0 && <div style={{ color: "var(--insp-muted)" }}>No documents attached yet.</div>}
          {docs.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 6 }}>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id} style={{ borderTop: "1px solid #EEF1F3" }}>
                    <td style={{ padding: "3px 6px", fontWeight: 600, whiteSpace: "nowrap" }}>{d.label}</td>
                    <td style={{ padding: "3px 6px" }}>
                      <button
                        type="button"
                        onClick={() => downloadJobAttachment(jobNo, d)}
                        style={{ border: "none", background: "none", color: "var(--insp-navy)", textDecoration: "underline", cursor: "pointer", padding: 0, fontSize: 12 }}
                      >
                        {d.original_filename}
                      </button>
                    </td>
                    <td style={{ padding: "3px 6px", color: "var(--insp-muted)" }}>{formatDocSize(d.size_bytes)}</td>
                    <td style={{ padding: "3px 6px", color: "var(--insp-muted)" }}>{d.uploaded_by?.full_name || d.uploaded_by?.email || "—"}</td>
                    <td style={{ padding: "3px 6px", textAlign: "right" }}>
                      {canEdit && (
                        <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "1px 8px", fontSize: 10, color: "var(--insp-red)" }} onClick={() => handleDelete(d)}>
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {canEdit && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select aria-label="Document type" value={label} onChange={(e) => setLabel(e.target.value)} style={{ padding: "4px 6px", fontSize: 12 }}>
                {JOB_DOC_LABELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              <input key={inputKey} aria-label="Document file" type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} style={{ fontSize: 12 }} />
              <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "3px 10px", fontSize: 11 }} disabled={!file || busy} onClick={handleUpload}>
                {busy ? "Uploading..." : "Upload"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
