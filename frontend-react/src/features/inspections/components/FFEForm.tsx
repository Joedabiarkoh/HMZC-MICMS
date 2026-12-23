import { FFE_CERT_TYPES, getFFEConfig, getEffectiveFFENote } from "../data/ffeCertTypes";
import { freshFFEState, changeFFEVariant } from "../data/inspectionHelpers";
import { InspectionCertificate } from "../types/inspection.types";
import VesselLookupPanel from "./VesselLookupPanel";
import SignatureCanvas from "./SignatureCanvas";

interface Props {
  current: InspectionCertificate;
  updateField: <K extends keyof InspectionCertificate>(key: K, value: InspectionCertificate[K]) => void;
  openCertificate: (certNo: string) => void;
}

/**
 * Requested directly: put HMZC's real FFE certificate templates (27
 * Word documents covering extinguishers, fixed gas/foam/watermist
 * systems, breathing apparatus, suits, life jackets, hydrostatic tests,
 * etc.) into the Firefighting Equipment division, harmonize every one
 * of them onto the same 3-row header (Vessel/Certificate No, IMO No/
 * Date, Class/Place of Service), and make the item tables incrementable
 * — the inspector adds or removes rows to match how many units they
 * actually found and serviced, rather than a fixed row count baked into
 * a template.
 *
 * One config-driven form handles all ~20 sub-types (see
 * ffeCertTypes.ts) instead of 20 separate hardcoded components — the
 * templates repeat the same handful of shapes (an item register, a
 * fixed system's technical-description + checklist + cylinder
 * register, a small checklist, or a readings table) with different
 * column/field sets, which is exactly what a config, not more
 * components, should express.
 */
export default function FFEForm({ current, updateField, openCertificate }: Props) {
  const ffe = current.ffe || freshFFEState(FFE_CERT_TYPES[0].id);
  const cfg = getFFEConfig(ffe.subType);
  const effectiveNote = getEffectiveFFENote(cfg, ffe);

  function updateFFE(patch: Partial<typeof ffe>) {
    updateField("ffe", { ...ffe, ...patch });
  }

  function changeSubType(id: string) {
    updateFFE(freshFFEState(id));
  }

  function updateTechnicalValue(key: string, value: string) {
    updateFFE({ technicalValues: { ...ffe.technicalValues, [key]: value } });
  }

  function addItemRow(table: "items" | "items2") {
    const cols = table === "items" ? cfg.itemColumns : cfg.items2Columns;
    const blank: Record<string, string> = {};
    for (const c of cols || []) blank[c.key] = "";
    updateFFE({ [table]: [...ffe[table], blank] } as any);
  }

  function removeItemRow(table: "items" | "items2", index: number) {
    const next = [...ffe[table]];
    next.splice(index, 1);
    updateFFE({ [table]: next } as any);
  }

  // Requested directly: "coping items across and pasting them below
  // for the next item is not possible now... at the moment it is one
  // cell at a time" — a plain HTML table's cells don't support a
  // spreadsheet-style multi-cell paste, so copying a row's values into
  // a new one below meant retyping every column by hand. Inserts a
  // full copy of the row directly below itself — same approach as
  // "+ Add Next Item to This Job" (Loose Gear's Standard Report) uses
  // for the one-item-per-certificate case, generalized here for any
  // multi-row item table.
  function duplicateItemRow(table: "items" | "items2", index: number) {
    const next = [...ffe[table]];
    next.splice(index + 1, 0, { ...next[index] });
    updateFFE({ [table]: next } as any);
  }

  function updateItemCell(table: "items" | "items2", index: number, key: string, value: string) {
    const next = [...ffe[table]];
    next[index] = { ...next[index], [key]: value };
    updateFFE({ [table]: next } as any);
  }

  function updateChecklistRow(index: number, patch: Partial<(typeof ffe.checklist)[number]>) {
    const next = [...ffe.checklist];
    next[index] = { ...next[index], ...patch };
    updateFFE({ checklist: next });
  }

  const itemTables = (
    <>
      {!!cfg.itemColumns?.length && (
        <ItemTable
          title={cfg.itemTableLabel || "Items"}
          columns={cfg.itemColumns}
          rows={ffe.items}
          onAdd={() => addItemRow("items")}
          onRemove={(i) => removeItemRow("items", i)}
          onDuplicate={(i) => duplicateItemRow("items", i)}
          onChange={(i, key, v) => updateItemCell("items", i, key, v)}
        />
      )}

      {!!cfg.items2Columns?.length && (
        <ItemTable
          title={cfg.items2Label || "Items"}
          columns={cfg.items2Columns}
          rows={ffe.items2}
          onAdd={() => addItemRow("items2")}
          onRemove={(i) => removeItemRow("items2", i)}
          onDuplicate={(i) => duplicateItemRow("items2", i)}
          onChange={(i, key, v) => updateItemCell("items2", i, key, v)}
        />
      )}
    </>
  );

  const checklistTable = !!cfg.checklistItems?.length && (
    <fieldset className="insp-fieldset">
      <legend className="insp-legend">Description of Inspection/Tests</legend>
      <table className="insp-cell-inputs" style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left", borderBottom: "1px solid #DCE1E5" }}>
            <th style={{ padding: "4px 6px", width: 32 }}>No</th>
            <th style={{ padding: "4px 6px" }}>Description</th>
            <th style={{ padding: "4px 6px", width: 220 }}>Result</th>
            <th style={{ padding: "4px 6px", width: 160 }}>Comment</th>
          </tr>
        </thead>
        <tbody>
          {ffe.checklist.map((row, i) => (
            <tr key={row.no} style={{ borderTop: "1px solid #EEF1F3" }}>
              <td style={{ padding: "4px 6px" }}>{row.no}</td>
              <td style={{ padding: "4px 6px" }}>{row.description}</td>
              <td style={{ padding: "4px 6px" }}>
                <select value={row.result} onChange={(e) => updateChecklistRow(i, { result: e.target.value as any })}>
                  <option value="">—</option>
                  <option value="done">Carried Out</option>
                  <option value="not_done">Not Carried Out</option>
                  <option value="na">N/A</option>
                </select>
              </td>
              <td style={{ padding: "4px 6px" }}>
                <input value={row.comment} onChange={(e) => updateChecklistRow(i, { comment: e.target.value })} style={{ width: "100%" }} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </fieldset>
  );

  return (
    <>
      <fieldset className="insp-fieldset">
        <legend className="insp-legend">Certificate Type</legend>
        <div className="insp-field">
          <label htmlFor="ffe-subtype">FFE Equipment / System</label>
          <select id="ffe-subtype" value={ffe.subType} onChange={(e) => changeSubType(e.target.value)}>
            {FFE_CERT_TYPES.filter((t) => !t.deprecated || t.id === ffe.subType).map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </div>
      </fieldset>

      {/* Harmonized header — same 3-row layout across every FFE sub-type,
          requested directly, replacing each template's own inconsistent
          header (some used "Ships/Rig name/Client/Location/Annual
          Service Date", others already used this shorter 3-row form). */}
      <fieldset className="insp-fieldset">
        <legend className="insp-legend">Certificate</legend>
        <div className="insp-row2">
          <div className="insp-field"><label htmlFor="ffe-vessel">Vessel</label><input id="ffe-vessel" value={current.vesselName} onChange={(e) => updateField("vesselName", e.target.value)} /></div>
          <div className="insp-field"><label htmlFor="ffe-cert-no">Certificate No</label><input id="ffe-cert-no" value={current.certNo} readOnly /></div>
        </div>
        <div className="insp-row2">
          <div className="insp-field"><label htmlFor="ffe-imo">IMO No</label><input id="ffe-imo" value={current.imoNo} onChange={(e) => updateField("imoNo", e.target.value)} /></div>
          <div className="insp-field"><label htmlFor="ffe-date">Date</label><input id="ffe-date" type="date" value={current.dateOfServicing} onChange={(e) => updateField("dateOfServicing", e.target.value)} /></div>
        </div>
        <div className="insp-row2">
          <div className="insp-field"><label htmlFor="ffe-class">Class/Flag</label><input id="ffe-class" value={ffe.certClass} onChange={(e) => updateFFE({ certClass: e.target.value })} /></div>
          <div className="insp-field"><label htmlFor="ffe-place">Place of Service</label><input id="ffe-place" value={ffe.placeOfService} onChange={(e) => updateFFE({ placeOfService: e.target.value })} /></div>
        </div>
      </fieldset>

      <VesselLookupPanel
        vesselName={current.vesselName}
        imoNo={current.imoNo}
        onOpenCertificate={(certNo, equipmentType) => {
          if (equipmentType === current.type) {
            openCertificate(certNo);
          } else {
            window.location.href = `/inspections?type=${equipmentType}&open=${encodeURIComponent(certNo)}`;
          }
        }}
      />

      {!!cfg.statement?.length && (
        <fieldset className="insp-fieldset">
          <legend className="insp-legend">Certifying Statement</legend>
          <div style={{ fontSize: 11.5 }}>
            {cfg.statement.map((r, i) => (r.bold ? <strong key={i}>{r.text}</strong> : <span key={i}>{r.text}</span>))}
          </div>
        </fieldset>
      )}

      {!!cfg.workCodes?.length && (
        <fieldset className="insp-fieldset">
          <legend className="insp-legend">Description of Work Codes</legend>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2px 16px", fontSize: 11.5 }}>
            {cfg.workCodes.map((w) => <div key={w}>{w}</div>)}
          </div>
        </fieldset>
      )}

      {/* Requested directly: "let make it selectable the type of system
          available on board... which will be the only name that will
          appear on the certificate" — only watermist_system sets
          cfg.variants today (see FFESystemVariant in ffeCertTypes.ts).
          Placed above Technical Description so picking the system comes
          before describing it. */}
      {!!cfg.variants?.length && (
        <fieldset className="insp-fieldset">
          <legend className="insp-legend">System Type</legend>
          <div className="insp-field">
            <label htmlFor="ffe-variant">Which system is installed on board?</label>
            <select id="ffe-variant" value={ffe.variant || ""} onChange={(e) => updateFFE(changeFFEVariant(ffe, e.target.value))}>
              <option value="">— Select —</option>
              {cfg.variants.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </div>
        </fieldset>
      )}

      {!!cfg.technicalFields?.length && (
        <fieldset className="insp-fieldset">
          <legend className="insp-legend">Technical Description</legend>
          {cfg.technicalFields.map((f) => (
            <div className="insp-field" key={f.key}>
              <label>{f.label}</label>
              <input value={ffe.technicalValues[f.key] || ""} onChange={(e) => updateTechnicalValue(f.key, e.target.value)} />
            </div>
          ))}
        </fieldset>
      )}

      {/* Requested directly: "move the cylinder details below the
          description of inspection for CO2, novec, wet chemical" —
          itemsAfterChecklist (see ffeCertTypes.ts) swaps which of these
          two blocks renders first; every other "system"/"items"
          sub-type keeps its existing item-table-before-checklist order
          (itemsAfterChecklist is unset/false for them). */}
      {!cfg.itemsAfterChecklist && itemTables}
      {checklistTable}
      {cfg.itemsAfterChecklist && itemTables}

      {!!cfg.readingsRows?.length && (
        <fieldset className="insp-fieldset">
          <legend className="insp-legend">Readings</legend>
          <table className="insp-cell-inputs" style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid #DCE1E5" }}>
                <th style={{ padding: "4px 6px" }}>Type of Vapor/Gas</th>
                <th style={{ padding: "4px 6px" }}>Measured Value</th>
                <th style={{ padding: "4px 6px" }}>Maximum Allowed</th>
                <th style={{ padding: "4px 6px" }}>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {cfg.readingsRows.map((r) => (
                <tr key={r.key} style={{ borderTop: "1px solid #EEF1F3" }}>
                  <td style={{ padding: "4px 6px" }}>{r.label}</td>
                  <td style={{ padding: "4px 6px" }}>
                    <input value={ffe.technicalValues[`reading_${r.key}`] || ""} onChange={(e) => updateTechnicalValue(`reading_${r.key}`, e.target.value)} />
                  </td>
                  <td style={{ padding: "4px 6px", color: "var(--insp-muted)" }}>{r.maxAllowed}</td>
                  <td style={{ padding: "4px 6px" }}>
                    <input value={ffe.technicalValues[`remarks_${r.key}`] || ""} onChange={(e) => updateTechnicalValue(`remarks_${r.key}`, e.target.value)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </fieldset>
      )}

      {effectiveNote && (
        <div style={{ margin: "0 0 14px", background: "#F4F6F7", border: "1px solid #DCE1E5", borderRadius: 6, padding: "8px 12px", fontSize: 11.5, color: "var(--insp-muted)" }}>
          {effectiveNote}
        </div>
      )}

      <fieldset className="insp-fieldset">
        <legend className="insp-legend">Comments</legend>
        <textarea rows={3} value={ffe.comments} onChange={(e) => updateFFE({ comments: e.target.value })} />
      </fieldset>

      {/* Requested directly — most of the 27 source templates didn't show
          a formal signature block (a few had a free-text "Prepared By /
          Approved By" line instead), so this was left out of the first
          pass. Reuses the same captainName/captainSig/engineerName/
          engineerSig fields the boat/crane certificates already have on
          InspectionCertificate — "Master" here is that same field boat
          certs label "Captain", "Technician" is the same field they
          label "Service Engineer" — rather than adding a parallel set of
          FFE-only signature fields for what's functionally identical. */}
      <fieldset className="insp-fieldset">
        <legend className="insp-legend">Signatures</legend>
        <div className="insp-row2">
          <div className="insp-field"><label htmlFor="ffe-master-name">Master Name (optional)</label><input id="ffe-master-name" value={current.captainName} onChange={(e) => updateField("captainName", e.target.value)} /></div>
          <div className="insp-field"><label htmlFor="ffe-technician-name">Technician Name</label><input id="ffe-technician-name" value={current.engineerName} onChange={(e) => updateField("engineerName", e.target.value)} /></div>
        </div>
        <div className="insp-row2">
          <SignatureCanvas label="Master Signature" value={current.captainSig} onChange={(v) => updateField("captainSig", v)} />
          <SignatureCanvas label="Technician Signature" value={current.engineerSig} onChange={(v) => updateField("engineerSig", v)} allowSavedDefault />
        </div>
      </fieldset>
    </>
  );
}

function ItemTable({
  title, columns, rows, onAdd, onRemove, onDuplicate, onChange,
}: {
  title: string;
  columns: { key: string; label: string }[];
  rows: Record<string, string>[];
  onAdd: () => void;
  onRemove: (i: number) => void;
  onDuplicate: (i: number) => void;
  onChange: (i: number, key: string, value: string) => void;
}) {
  return (
    <fieldset className="insp-fieldset">
      <legend className="insp-legend">{title}</legend>
      <div style={{ overflowX: "auto" }}>
        <table className="insp-cell-inputs" style={{ width: "100%", fontSize: 12, borderCollapse: "collapse", minWidth: columns.length * 110 }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid #DCE1E5" }}>
              <th style={{ padding: "4px 6px", width: 30 }}>#</th>
              {columns.map((c) => <th key={c.key} style={{ padding: "4px 6px" }}>{c.label}</th>)}
              <th style={{ width: 62 }}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} style={{ borderTop: "1px solid #EEF1F3" }}>
                <td style={{ padding: "4px 6px", color: "var(--insp-muted)" }}>{i + 1}</td>
                {columns.map((c) => (
                  <td key={c.key} style={{ padding: "4px 6px" }}>
                    <input value={row[c.key] || ""} onChange={(e) => onChange(i, c.key, e.target.value)} style={{ width: "100%" }} />
                  </td>
                ))}
                <td style={{ padding: "4px 6px", display: "flex", gap: 4 }}>
                  {/* Requested directly: "coping items across and
                      pasting them below for the next item is not
                      possible now... one cell at a time." Copies this
                      row's values into a new row right below it. */}
                  <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "2px 8px", fontSize: 11 }} title="Duplicate this row" onClick={() => onDuplicate(i)}>
                    ⧉
                  </button>
                  <button type="button" className="insp-btn insp-btn-outline" style={{ padding: "2px 8px", fontSize: 11, color: "var(--insp-red)" }} title="Remove this row" onClick={() => onRemove(i)}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="insp-btn insp-btn-outline" style={{ marginTop: 8, width: "auto", padding: "5px 14px", fontSize: 12 }} onClick={onAdd}>
        + Add Row
      </button>
    </fieldset>
  );
}
