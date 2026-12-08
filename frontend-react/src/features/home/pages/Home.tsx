import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../../context/AuthContext";
import { hasPermission, PERM } from "../../auth/types/auth.types";
import { Job, listJobs } from "../../inspections/services/jobs.api";
import { listPurchaseOrders } from "../../finance/services/purchaseOrders.api";
import type { PurchaseOrder } from "../../finance/types/purchaseOrder.types";
import "../home.css";

interface Item {
  key: string;
  text: string;
  to: string;
  action: string;
  tone: "warn" | "info";
}

/**
 * Landing page after sign-in: what needs doing, rather than a bare menu.
 * Each tile and row only appears if the signed-in role may see that data
 * (jobs need job.view, purchase orders need finance.view), so a technician
 * and a finance clerk each get a relevant page.
 */
export default function Home() {
  const { user } = useAuth();
  const canJobs = hasPermission(user, PERM.JOB_VIEW);
  const canFin = hasPermission(user, PERM.FIN_VIEW);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [pos, setPos] = useState<PurchaseOrder[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (canJobs) listJobs().then(setJobs).catch(() => setFailed(true));
    if (canFin) listPurchaseOrders().then(setPos).catch(() => setFailed(true));
  }, [canJobs, canFin]);

  const openJobs = (jobs || []).filter((j) => j.status === "open");
  const closedMissingDocs = (jobs || []).filter((j) => j.status === "closed" && !(j.has_check_sheet && j.has_service_report));
  const poPending = (pos || []).filter((p) => p.status === "pending_approval");
  const jobsPoPending = openJobs.filter((j) => j.po_pending);

  const items: Item[] = [
    ...closedMissingDocs.map((j): Item => ({
      key: `doc-${j.job_no}`,
      text: `${j.job_no} (${j.vessel_name}) is closed without ${!j.has_check_sheet && !j.has_service_report ? "a check sheet or service report" : !j.has_check_sheet ? "a check sheet" : "a service report"}`,
      to: "/jobs/open?status=closed&missing=1",
      action: "Add",
      tone: "warn",
    })),
    ...poPending.map((p): Item => ({ key: `po-${p.po_no}`, text: `${p.po_no} (${p.vendor_name}) is waiting for approval`, to: "/finance/purchase-orders", action: "Review", tone: "info" })),
    ...jobsPoPending.map((j): Item => ({ key: `jpo-${j.job_no}`, text: `${j.job_no} (${j.vessel_name}) is still waiting for a customer PO number`, to: "/jobs/open", action: "Open", tone: "info" })),
  ];

  const loading = (canJobs && jobs === null && !failed) || (canFin && pos === null && !failed);
  const name = user?.full_name || user?.email || "";

  return (
    <div className="home">
      <h1 className="home-title">Welcome back{name ? `, ${name}` : ""}</h1>
      <p className="home-sub">Here's what needs attention today.</p>

      <div className="home-tiles">
        {canJobs && (
          <Link to="/jobs/open" className="home-tile">
            <span className="home-tile-label">Open jobs</span>
            <span className="home-tile-value">{jobs ? openJobs.length : "–"}</span>
          </Link>
        )}
        {canJobs && (
          <Link to="/jobs/open?status=closed&missing=1" className="home-tile">
            <span className="home-tile-label">Closed, documents missing</span>
            <span className="home-tile-value">{jobs ? closedMissingDocs.length : "–"}</span>
          </Link>
        )}
        {canFin && (
          <Link to="/finance/purchase-orders" className="home-tile">
            <span className="home-tile-label">POs awaiting approval</span>
            <span className="home-tile-value">{pos ? poPending.length : "–"}</span>
          </Link>
        )}
      </div>

      <section className="home-card" aria-label="Needs attention">
        <div className="home-card-head">Needs attention</div>
        {failed && <div className="home-empty">Couldn't load everything. Refresh to try again.</div>}
        {loading && <div className="home-empty">Loading…</div>}
        {!loading && !failed && items.length === 0 && <div className="home-empty">You're all caught up.</div>}
        {items.map((it) => (
          <div className="home-row" key={it.key}>
            <span>{it.text}</span>
            <Link to={it.to} className={`home-pill home-pill-${it.tone}`}>{it.action}</Link>
          </div>
        ))}
      </section>

      <div className="home-links">
        {hasPermission(user, PERM.CERT_EDIT) && <Link to="/inspections">Start an inspection</Link>}
        {canJobs && <Link to="/jobs/open">Open jobs</Link>}
        {hasPermission(user, PERM.CERT_VIEW) && <Link to="/certificates/log">Certificate log</Link>}
        {canFin && <Link to="/finance">Finance dashboard</Link>}
      </div>
    </div>
  );
}
