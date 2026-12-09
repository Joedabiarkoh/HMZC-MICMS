import { Fragment, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import "../inspections.css";
import { useAuth } from "../../../context/AuthContext";
import { hasPermission, PERM } from "../../auth/types/auth.types";
import CloseJobDialog from "../components/CloseJobDialog";
import JobDocuments, { JobDocStatus } from "../components/JobDocuments";
import JobHeading from "../components/JobHeading";
import { Job, listJobs } from "../services/jobs.api";

type SortMode = "oldest" | "newest" | "vessel";
type StatusFilter = "open" | "closed" | "all";

/**
 * The job file list. One job number holds a vessel's PO and everything done
 * under it: its certificates, and the check sheet used on board and the
 * on-board service report. Those two documents belong to the JOB (not to each
 * certificate). They are requested when the job is closed but never enforced:
 * a job missing either one shows "Missing: ..." right beside it here, and the
 * documents can be attached at any time, open or closed.
 *
 * Sorted oldest-opened-first by default so jobs most likely to have been
 * forgotten surface at the top.
 */
export default function OpenJobs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("oldest");
  const initialStatus = searchParams.get("status");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(initialStatus === "closed" || initialStatus === "all" ? initialStatus : "open");
  const [missingOnly, setMissingOnly] = useState(searchParams.get("missing") === "1");
  // Job being closed: opens CloseJobDialog, which asks for the check sheet
  // and service report before closing.
  const [closeTarget, setCloseTarget] = useState("");
  // Jobs whose document panel is expanded in the list.
  const [filesOpen, setFilesOpen] = useState<Set<string>>(new Set());

  async function load() {
    setError("");
    try {
      setJobs(await listJobs());
    } catch {
      setError("Couldn't load jobs. Check your connection and try again.");
    }
  }

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (jobs || []).filter((j) => {
      if (statusFilter !== "all" && j.status !== statusFilter) return false;
      if (missingOnly && j.has_check_sheet && j.has_service_report) return false;
      if (!q) return true;
      return (
        j.job_no.toLowerCase().includes(q) ||
        (j.title || "").toLowerCase().includes(q) ||
        (j.scope || "").toLowerCase().includes(q) ||
        j.vessel_name.toLowerCase().includes(q) ||
        (j.imo_no || "").toLowerCase().includes(q) ||
        (j.po_number || "").toLowerCase().includes(q) ||
        (j.customer_name || "").toLowerCase().includes(q)
      );
    });
    const sorted = [...list];
    if (sortMode === "oldest") sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
    else if (sortMode === "newest") sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    else sorted.sort((a, b) => a.vessel_name.localeCompare(b.vessel_name));
    return sorted;
  }, [jobs, search, sortMode, statusFilter, missingOnly]);

  // Same action as CertificateLog.tsx's "Close Job": requires jobs.create
  // (opening/closing a job is the one thing an admin might want to restrict
  // to specific people; see core/permissions.py's own comment on JOB_CREATE).
  function handleCloseJob(jobNo: string) {
    setCloseTarget(jobNo);
  }

  function toggleFiles(jobNo: string) {
    setFilesOpen((prev) => {
      const next = new Set(prev);
      if (next.has(jobNo)) next.delete(jobNo);
      else next.add(jobNo);
      return next;
    });
  }

  function daysOpen(createdAt: string): number {
    return Math.floor((Date.now() - new Date(createdAt).getTime()) / (1000 * 60 * 60 * 24));
  }

  function goToVessel(job: Job) {
    const params = new URLSearchParams();
    params.set("vesselName", job.vessel_name);
    if (job.imo_no) params.set("imoNo", job.imo_no);
    navigate(`/inspections?${params.toString()}`);
  }

  const canEditJobs = hasPermission(user, PERM.JOB_CREATE);
  const countLabel = jobs === null ? "Loading..." : `${filtered.length} job${filtered.length === 1 ? "" : "s"}`;

  return (
    <div className="inspections-page">
      {closeTarget && (
        <CloseJobDialog
          jobNo={closeTarget}
          onCancel={() => setCloseTarget("")}
          onClosed={() => {
            setCloseTarget("");
            load();
          }}
        />
      )}
      <div className="insp-topbar">
        <div>
          <h1>Jobs</h1>
          <p>Each job number files one PO with its scope: certificates, the check sheet used on board and the service report.</p>
        </div>
      </div>

      <div style={{ padding: "16px 20px" }}>
        {error && (
          <div style={{ background: "#FBF0E2", border: "1px solid #B4690E", color: "#7A4A08", borderRadius: 6, padding: "8px 12px", fontSize: 12, marginBottom: 12 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
          <input
            type="text"
            placeholder="Search by vessel, job, heading, IMO, PO, or customer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ padding: "8px 10px", border: "1px solid #C9D1D8", borderRadius: 6, fontSize: 13, minWidth: 320 }}
          />
          <select aria-label="Job status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} style={{ padding: "8px 10px", border: "1px solid #C9D1D8", borderRadius: 6, fontSize: 13 }}>
            <option value="open">Open jobs</option>
            <option value="closed">Closed jobs</option>
            <option value="all">All jobs</option>
          </select>
          <select aria-label="Sort jobs" value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)} style={{ padding: "8px 10px", border: "1px solid #C9D1D8", borderRadius: 6, fontSize: 13 }}>
            <option value="oldest">Oldest opened first</option>
            <option value="newest">Newest opened first</option>
            <option value="vessel">Vessel (A–Z)</option>
          </select>
          <label style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" checked={missingOnly} onChange={(e) => setMissingOnly(e.target.checked)} />
            Only jobs with missing documents
          </label>
          <span style={{ fontSize: 11.5, color: "var(--insp-muted)" }}>{countLabel}</span>
        </div>

        <table className="users-table" style={{ width: "100%", borderCollapse: "collapse", background: "#fff", borderRadius: 8, overflow: "hidden", border: "1px solid #DCE1E5" }}>
          <thead>
            <tr>
              <th>Job No</th><th>Vessel</th><th>IMO No.</th><th>PO / Customer</th><th>Certificates</th><th>Documents</th><th>Status</th><th>Opened By</th><th></th>
            </tr>
          </thead>
          <tbody>
            {jobs !== null && filtered.length === 0 && (
              <tr><td colSpan={9} style={{ textAlign: "center", padding: 24, color: "#6B7480" }}>No jobs match.</td></tr>
            )}
            {filtered.map((job) => {
              const open = daysOpen(job.created_at);
              const isOpen = job.status === "open";
              const showFiles = filesOpen.has(job.job_no);
              return (
                <Fragment key={job.job_no}>
                  <tr style={{ borderTop: "1px solid #E4E8EB" }}>
                    <td style={{ padding: "8px 12px", fontWeight: 700 }}>
                      <div>{job.job_no}</div>
                      <JobHeading job={job} canEdit={hasPermission(user, PERM.CERT_EDIT)} onChanged={load} />
                    </td>
                    <td style={{ padding: "8px 12px" }}>{job.vessel_name}</td>
                    <td style={{ padding: "8px 12px" }}>{job.imo_no || "—"}</td>
                    <td style={{ padding: "8px 12px" }}>
                      {job.po_number ? `PO ${job.po_number}` : job.po_pending ? `Pending — ${job.customer_name || "not recorded"}` : "—"}
                    </td>
                    <td style={{ padding: "8px 12px" }}>{job.certificate_count}</td>
                    <td style={{ padding: "8px 12px" }}><JobDocStatus job={job} /></td>
                    <td style={{ padding: "8px 12px", color: isOpen && open >= 7 ? "var(--insp-red)" : undefined, fontWeight: isOpen && open >= 7 ? 700 : undefined }}>
                      {isOpen ? (open === 0 ? "Open, today" : `Open, ${open} day${open === 1 ? "" : "s"}`) : `Closed${job.closed_at ? ` ${new Date(job.closed_at).toLocaleDateString()}` : ""}`}
                    </td>
                    <td style={{ padding: "8px 12px" }}>{job.created_by?.full_name || job.created_by?.email || "—"}</td>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap" }}>
                      <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "3px 10px", fontSize: 11, marginRight: 6 }} onClick={() => toggleFiles(job.job_no)} aria-expanded={showFiles}>
                        {showFiles ? "Hide documents" : "Documents"}
                      </button>
                      {isOpen && (
                        <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "3px 10px", fontSize: 11, marginRight: 6 }} onClick={() => goToVessel(job)}>
                          View / Add Certificates
                        </button>
                      )}
                      {isOpen && canEditJobs && (
                        <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "3px 10px", fontSize: 11 }} onClick={() => handleCloseJob(job.job_no)}>
                          Close Job
                        </button>
                      )}
                    </td>
                  </tr>
                  {showFiles && (
                    <tr>
                      <td colSpan={9} style={{ background: "#F8FAFB", padding: "4px 0" }}>
                        <JobDocuments jobNo={job.job_no} canEdit={canEditJobs} onChanged={load} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
