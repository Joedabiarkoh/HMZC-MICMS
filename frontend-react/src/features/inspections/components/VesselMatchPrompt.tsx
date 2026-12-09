import { useEffect, useRef, useState } from "react";
import { matchVessels, VesselMatch } from "../services/inspection.api";

interface Props {
  vesselName: string;
  imoNo: string;
  /** Called with the vessel's details as already on file when the user confirms it is the same vessel. */
  onApply: (vesselName: string, imoNo: string) => void;
}

/**
 * As a vessel name or IMO is typed, looks for a vessel already on file under that IMO or name
 * (ignoring case, spacing and an MV/MT prefix) and asks whether it is the same one. Confirming
 * fills in the name and IMO as first recorded, so details left blank now (or typed slightly
 * differently) match the earlier entry instead of creating a second copy of the vessel.
 * Nothing changes unless the user says yes.
 */
export default function VesselMatchPrompt({ vesselName, imoNo, onApply }: Props) {
  const [matches, setMatches] = useState<VesselMatch[]>([]);
  const [dismissed, setDismissed] = useState("");
  const seq = useRef(0);
  const name = vesselName.trim();
  const imo = imoNo.trim();
  const key = `${name}|${imo}`;

  useEffect(() => {
    const mine = ++seq.current;
    if (name.length < 3 && imo.replace(/\D/g, "").length < 7) {
      setMatches([]);
      return;
    }
    const t = setTimeout(() => {
      matchVessels(name, imo)
        .then((m) => { if (mine === seq.current) setMatches(m); })
        .catch(() => { if (mine === seq.current) setMatches([]); });
    }, 700);
    return () => clearTimeout(t);
  }, [name, imo]);

  if (dismissed === key) return null;
  // Only ask when what is on file differs from what is typed (a different spelling, or details we can fill in).
  const candidates = matches.filter((m) => (m.vessel_name || "").trim() !== name || (m.imo_no || "").trim() !== imo);
  if (candidates.length === 0) return null;
  const m = candidates[0];
  const conflict = !!(imo && m.imo_no && m.imo_no.trim() !== imo);

  return (
    <div role="status" className="no-print" style={{ background: "#FFF7E0", border: "1px solid #D9A441", color: "#5E4710", borderRadius: 6, padding: "8px 12px", fontSize: 12.5, margin: "6px 0 10px" }}>
      <div>
        <strong>Is this the same vessel?</strong> Already on file: {m.vessel_name || "(no name)"}{m.imo_no ? ` — IMO ${m.imo_no}` : " — no IMO recorded"}.
        {conflict && <> You entered IMO {imo}; confirming will use the one on file.</>}
        {candidates.length > 1 && <> ({candidates.length - 1} other possible match{candidates.length > 2 ? "es" : ""} on file.)</>}
      </div>
      <div style={{ marginTop: 6, display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="insp-btn insp-btn-primary" style={{ width: "auto", padding: "4px 12px", fontSize: 12 }}
          onClick={() => { onApply(m.vessel_name || name, m.imo_no || imo); setDismissed(""); }}>
          Yes, same vessel — use these details
        </button>
        <button type="button" className="insp-btn insp-btn-outline" style={{ width: "auto", padding: "4px 12px", fontSize: 12 }} onClick={() => setDismissed(key)}>
          No, different vessel
        </button>
      </div>
    </div>
  );
}
