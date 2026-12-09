import { useState } from "react";
import { Job, setJobDetails } from "../services/jobs.api";

interface Props {
  job: Job;
  canEdit: boolean;
  onChanged: () => void;
}

/** A job's heading and scope, shown in the Jobs list; editable (older jobs have no heading yet). */
export default function JobHeading({ job, canEdit, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(job.title || "");
  const [scope, setScope] = useState(job.scope || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!title.trim()) {
      setError("Enter a heading.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await setJobDetails(job.job_no, title.trim(), scope.trim());
      setEditing(false);
      onChanged();
    } catch (e: any) {
      setError(e?.response?.data?.detail || "Couldn't save. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <div style={{ fontWeight: 400 }}>
        <input aria-label="Job heading" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="Heading" style={{ width: "100%", fontSize: 12.5, padding: "4px 6px", marginBottom: 4 }} />
        <textarea aria-label="Job scope" rows={2} value={scope} onChange={(e) => setScope(e.target.value)} placeholder="Scope (optional)" style={{ width: "100%", fontSize: 12, padding: "4px 6px" }} />
        {error && <div style={{ color: "var(--insp-red)", fontSize: 11 }}>{error}</div>}
        <button type="button" className="insp-btn insp-btn-primary" style={{ padding: "2px 10px", fontSize: 11, marginRight: 6 }} disabled={busy} onClick={save}>{busy ? "Saving..." : "Save"}</button>
        <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "2px 10px", fontSize: 11 }} disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
      </div>
    );
  }

  return (
    <div style={{ fontWeight: 400 }}>
      {job.title ? <div style={{ fontWeight: 700, fontSize: 12.5 }}>{job.title}</div> : <div style={{ color: "var(--insp-amber, #B4690E)", fontSize: 12 }}>No heading yet</div>}
      {job.scope && <div style={{ fontSize: 11.5, color: "#243040", whiteSpace: "pre-wrap" }}>{job.scope}</div>}
      {canEdit && (
        <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "1px 8px", fontSize: 10.5, marginTop: 3 }} onClick={() => { setTitle(job.title || ""); setScope(job.scope || ""); setEditing(true); }}>
          {job.title ? "Edit heading" : "Add heading"}
        </button>
      )}
    </div>
  );
}
