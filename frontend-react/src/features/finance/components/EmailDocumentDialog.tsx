import { useState } from "react";
import { emailDocument } from "../services/finance.api";

interface Props {
  kind: "quotation" | "invoice";
  docNo: string;
  customer: string;
  onClose: () => void;
}

/** "Email" option on quotations and invoices: sends the PDF from the server to an address you type. */
export default function EmailDocumentDialog({ kind, docNo, customer, onClose }: Props) {
  const [to, setTo] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const label = kind === "quotation" ? "quotation" : "invoice";

  async function send() {
    setBusy(true);
    setError("");
    try {
      await emailDocument(kind, docNo, to.trim(), message);
      setSent(true);
    } catch (e: any) {
      const detail = e?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : e?.response ? "Couldn't send the email." : "Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="email-doc-title" className="no-print"
      style={{ position: "fixed", inset: 0, background: "rgba(15,25,35,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2000 }}>
      <div style={{ background: "#fff", borderRadius: 10, maxWidth: 460, width: "92%", padding: 22, boxShadow: "0 10px 40px rgba(0,0,0,.3)" }}>
        <div id="email-doc-title" style={{ fontWeight: 700, fontSize: 15, color: "#1F3B5C", marginBottom: 8 }}>Email {label} {docNo}</div>
        {sent ? (
          <>
            <p style={{ fontSize: 13, color: "#2F6B2B" }}>Sent to {to.trim()} with the PDF attached.</p>
            <div style={{ textAlign: "right" }}><button className="finance-btn finance-btn-primary" autoFocus onClick={onClose}>Done</button></div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 12.5, color: "#6B7480", marginTop: 0 }}>The PDF is attached automatically. Customer: {customer || "—"}.</p>
            <div className="finance-field">
              <label htmlFor="email-doc-to">Send to</label>
              <input id="email-doc-to" type="email" autoFocus value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@company.com" disabled={busy} />
            </div>
            <div className="finance-field">
              <label htmlFor="email-doc-msg">Message (optional)</label>
              <textarea id="email-doc-msg" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} disabled={busy} style={{ width: "100%" }} />
            </div>
            {error && <div style={{ background: "#FBEEEC", border: "1px solid #B3382C", color: "#7A241B", borderRadius: 6, padding: "8px 12px", fontSize: 12, margin: "8px 0" }}>{error}</div>}
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
              <button className="finance-btn finance-btn-outline" onClick={onClose} disabled={busy}>Cancel</button>
              <button className="finance-btn finance-btn-primary" onClick={send} disabled={busy || !to.trim()}>{busy ? "Sending..." : "Send email"}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
