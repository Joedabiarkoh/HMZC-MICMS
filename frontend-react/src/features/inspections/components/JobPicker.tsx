import { useState } from "react";
import VesselMatchPrompt from "./VesselMatchPrompt";
import { createJob, Job, listJobs } from "../services/jobs.api";
import { InspectionCertificate, EquipmentTypeKey } from "../types/inspection.types";
import { reportTypeLabel } from "../data/groupCertificatesByVessel";
import { useAuth } from "../../../context/AuthContext";
import { hasPermission, PERM } from "../../auth/types/auth.types";

interface Props {
  vesselName: string;
  imoNo: string;
  onVesselChange: (v: string) => void;
  onImoChange: (v: string) => void;
  onJobSelected: (job: Job) => void;
  // Requested directly: "when the job number is used to search for a
  // certificate to review... the certificate is created as draft" —
  // before this, "Use This Job" was the ONLY action a job row offered,
  // so a technician who just wanted to see what's already under a job
  // had no choice but to drop into a brand-new blank draft to get
  // there. certificates is this device's already-loaded cache (the
  // same one InspectionWorkspace/VesselLookupPanel use), filtered
  // per-job below so each row can list and open its own real,
  // already-issued certificates instead.
  certificates: Record<string, InspectionCertificate>;
  onOpenCertificate: (certNo: string, equipmentType: EquipmentTypeKey) => void;
}

// Requested directly: "before you create a certificate job number
// must be created for you and all the certificate that will be
// created within that job number will be grouped under that job
// number" then, generalizing from Loose Gear only: "the job creation
// number should be for all the certificate, so that all certificate
// issued will stay under that job number and easy to track, as the
// same vessel can be visited on different occassion for different
// POs." Shown by InspectionWorkspace.tsx for ANY equipment type, in
// place of that type's normal form, for a brand-new certificate not
// yet tied to a Job — a technician must pick an existing open Job for
// this vessel, or start a new one (with a PO or an explicit "PO not
// available yet" + customer name — see po_pending), before the
// certificate itself gets created.
export default function JobPicker({ vesselName, imoNo, onVesselChange, onImoChange, onJobSelected, certificates, onOpenCertificate }: Props) {
  const { user } = useAuth();
  // Requested directly: "check access grant as who can manage add
  // certificate and close certificate[,] technician who does not have
  // permission to close certificate can only add but cannot close the
  // job order." jobs.create is what backend-fastapi's create_job AND
  // close_job both require (see core/permissions.py) — someone with
  // only jobs.view + certificates.edit can join an existing open job
  // and add certificates to it (see "+ Add a Certificate" above), but
  // was still shown this whole "Start New Job" section and would only
  // find out they can't open one after a 403 from the backend. Hidden
  // outright now, matching how Close Job is already gated in
  // CertificateLog.tsx/OpenJobs.tsx.
  const canManageJobs = hasPermission(user, PERM.JOB_CREATE);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busyJobNo, setBusyJobNo] = useState("");
  const [poNumber, setPoNumber] = useState("");
  const [poPending, setPoPending] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [title, setTitle] = useState("");
  const [scope, setScope] = useState("");

  async function findJobs() {
    if (!vesselName.trim()) {
      setError("Enter a vessel name first.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const openJobs = await listJobs(vesselName.trim(), "open");
      setJobs(openJobs);
    } catch {
      setError("Couldn't look up jobs for this vessel — check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  function useJob(job: Job) {
    onVesselChange(job.vessel_name);
    onImoChange(job.imo_no || "");
    onJobSelected(job);
  }

  async function startNewJob() {
    if (!vesselName.trim()) {
      setError("Enter a vessel name first.");
      return;
    }
    if (!title.trim()) {
      setError("Give the job a heading, for example \"Annual lifeboat and davit survey\".");
      return;
    }
    if (!poNumber.trim() && !poPending) {
      setError("Enter a PO number, or check \"PO not available yet.\"");
      return;
    }
    if (poPending && !customerName.trim()) {
      setError("Enter the customer name — required when the PO isn't available yet.");
      return;
    }
    setBusyJobNo("__new__");
    setError("");
    try {
      const job = await createJob({ vesselName: vesselName.trim(), imoNo: imoNo.trim(), poNumber: poNumber.trim(), poPending, customerName: customerName.trim(), title: title.trim(), scope: scope.trim() });
      onImoChange(job.imo_no || "");
      onJobSelected(job);
    } catch (err: any) {
      setError(err?.response?.data?.detail || "Couldn't start a new job — check your connection and try again.");
    } finally {
      setBusyJobNo("");
    }
  }

  return (
    <fieldset className="insp-fieldset">
      <legend className="insp-legend">Job</legend>
      <p className="insp-help-note">
        Every certificate issued for this vessel visit is grouped under one Job — pick an existing open job below, or start a new one.
      </p>
      <div className="insp-row2">
        <div className="insp-field">
          <label htmlFor="jp-vessel">Vessel</label>
          <input id="jp-vessel" value={vesselName} onChange={(e) => { onVesselChange(e.target.value); setJobs(null); }} />
        </div>
        <div className="insp-field">
          <label htmlFor="jp-imo">IMO No. (optional)</label>
          <input id="jp-imo" value={imoNo} onChange={(e) => onImoChange(e.target.value)} />
        </div>
      </div>
      <VesselMatchPrompt vesselName={vesselName} imoNo={imoNo} onApply={(n, i) => { onVesselChange(n); onImoChange(i); setJobs(null); }} />
      <button type="button" className="insp-btn insp-btn-outline" onClick={findJobs} disabled={loading}>
        {loading ? "Looking..." : "Find Open Jobs for This Vessel"}
      </button>

      {error && <p style={{ color: "var(--insp-red)", fontSize: 11.5, marginTop: 8 }}>{error}</p>}

      {jobs !== null && (
        <div style={{ marginTop: 10 }}>
          {jobs.length === 0 ? (
            <p className="insp-help-note">No open jobs for this vessel yet.</p>
          ) : (
            jobs.map((job) => {
              const existing = Object.values(certificates).filter((c) => c.jobRef === job.job_no);
              return (
                <div key={job.job_no} style={{ border: "1px solid #DCE1E5", borderRadius: 6, padding: "8px 10px", marginBottom: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 12.5 }}>{job.title || <span style={{ color: "var(--insp-muted)", fontWeight: 400 }}>(no heading)</span>}</div>
                      <div style={{ fontSize: 11, color: "var(--insp-navy)" }}>{job.job_no}</div>
                      {job.scope && <div style={{ fontSize: 11, color: "#243040", whiteSpace: "pre-wrap" }}>{job.scope}</div>}
                      <div style={{ fontSize: 10.5, color: "var(--insp-muted)" }}>
                        {job.po_number ? `PO ${job.po_number}` : job.po_pending ? `PO pending — ${job.customer_name || "customer not recorded"}` : "No PO on file"}
                        {" — "}{job.certificate_count} certificate{job.certificate_count === 1 ? "" : "s"} so far — opened {new Date(job.created_at).toLocaleDateString()} by {job.created_by?.full_name || job.created_by?.email || "—"}
                      </div>
                    </div>
                    <button type="button" className="insp-btn insp-btn-primary" style={{ padding: "4px 12px", fontSize: 11.5 }} onClick={() => useJob(job)} disabled={busyJobNo !== ""}>
                      + Add a Certificate
                    </button>
                  </div>
                  {existing.length > 0 && (
                    <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #EEF1F3" }}>
                      {existing.map((c) => (
                        <div key={c.certNo} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "3px 0", fontSize: 11 }}>
                          <span>
                            <strong>{c.certNo}</strong> — {reportTypeLabel(c)}{" "}
                            <span style={{ color: c.status === "final" ? "var(--insp-green, #1a7f37)" : "var(--insp-muted)" }}>
                              ({c.status === "final" ? "Finalized" : "Draft"})
                            </span>
                          </span>
                          <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "2px 10px", fontSize: 11 }} onClick={() => onOpenCertificate(c.certNo, c.type)}>
                            Open
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  {existing.length === 0 && job.certificate_count > 0 && (
                    <p className="insp-help-note" style={{ marginTop: 6, marginBottom: 0 }}>
                      {job.certificate_count} certificate{job.certificate_count === 1 ? "" : "s"} on this job aren't visible to your account yet.
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {canManageJobs ? (
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #E4E7E9" }}>
          <div style={{ fontWeight: 700, fontSize: 12, color: "var(--insp-navy)", marginBottom: 8 }}>Start New Job</div>
          <div className="insp-field">
            <label htmlFor="jp-title">Job heading</label>
            <input id="jp-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder="What this visit is for, e.g. Annual lifeboat and davit survey" />
          </div>
          <div className="insp-field">
            <label htmlFor="jp-scope">Scope (optional)</label>
            <textarea id="jp-scope" rows={2} value={scope} onChange={(e) => setScope(e.target.value)} placeholder="Equipment and work covered by this job" />
          </div>
          <div className="insp-row2">
            <div className="insp-field">
              <label htmlFor="jp-po">PO Number</label>
              <input id="jp-po" value={poNumber} onChange={(e) => setPoNumber(e.target.value)} disabled={poPending} placeholder="e.g. PO-99887" />
            </div>
            <div className="insp-field" style={{ display: "flex", alignItems: "flex-end", paddingBottom: 6 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--insp-muted)" }}>
                <input type="checkbox" checked={poPending} onChange={(e) => { setPoPending(e.target.checked); if (e.target.checked) setPoNumber(""); }} />
                PO not available yet
              </label>
            </div>
          </div>
          {poPending && (
            <div className="insp-field">
              <label htmlFor="jp-customer">Customer Name</label>
              <input id="jp-customer" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Who this job is for, until the PO arrives" />
            </div>
          )}
          <button type="button" className="insp-btn insp-btn-primary" style={{ marginTop: 6 }} onClick={startNewJob} disabled={busyJobNo !== ""}>
            {busyJobNo === "__new__" ? "Starting..." : "+ Start New Job for This Vessel"}
          </button>
        </div>
      ) : (
        <p className="insp-help-note" style={{ marginTop: 14, paddingTop: 14, borderTop: "1px solid #E4E7E9" }}>
          You don't have permission to open or close jobs — pick an existing open job above to add a certificate to it. Ask an administrator if you need to start a new job.
        </p>
      )}
    </fieldset>
  );
}
