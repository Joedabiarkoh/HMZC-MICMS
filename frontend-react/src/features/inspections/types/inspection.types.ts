// Types for the Inspections / Certificates module.
//
// This is the first real implementation of the "Certificates" page named
// in the architecture diagram (see src/pages/README.md) but never coded
// in the source chat. It ports the checklist system that previously
// existed as a standalone tool (hmzc_certificate_system_v3.html) into
// this project's module conventions, matching how finance.types.ts is
// structured.

export type EquipmentTypeKey =
  | "lifeboat"
  | "rescueboat"
  | "freefall_dry"
  | "freefall_tanker"
  | "crane"
  | "firefighting"
  | "loosegear"
  | "calibration"
  // Requested directly, given the exact section layout (Gangway
  // Details / Test Details / Inspection Result) — its own listed
  // subsection under Lifting Appliances (see TYPE_GROUPS in
  // InspectionWorkspace.tsx), alongside crane/loosegear.
  | "gangway_load_test"
  // Requested directly: incorporate HMZC's own
  // HMZC_FRC_Service_Report_Template.docx (Installation/Replacement of
  // the self-righting bag & CO2 activation bottle) as its own listed
  // subsection under Lifesaving Appliances, alongside lifeboat/
  // rescueboat/freefall_* — see TYPE_GROUPS in InspectionWorkspace.tsx.
  // First tried as a toggle nested inside a Rescue Boat certificate
  // (data-presence-gated, kind stayed "boat"); moved to its own kind
  // ("frcservice", see EquipmentTypeConfig below) once that turned out
  // not to be discoverable enough — it never showed up in the
  // Lifesaving Appliances subsection list itself.
  | "frc_service"
  // Requested directly: incorporate HMZC's own
  // HMZC_Hook_Reinstallation_Certificate.docx (re-installation of the
  // release hook assembly on a lifeboat/rescue boat/free-fall boat,
  // with its Inspection & Test Check Sheet and proof-load test) as its
  // own listed subsection under Lifesaving Appliances, same as
  // frc_service above — see TYPE_GROUPS in InspectionWorkspace.tsx.
  | "hook_reinstall"
  // Requested directly: "photo report for FFE and Calibration should
  // be all together for the vessel but not for each inspection, make
  // a section for photo report that the technician can select and
  // make a photo report for the inspection done for the vessel." FFE
  // and Calibration certificates are split into many narrow sub-type
  // certificates per vessel visit (Fire Extinguisher, CO2 System,
  // Pressure Gauge, ...) — tying photo evidence to one of those would
  // fragment it across however many sub-type certs happened to be
  // issued that visit. Originally one combined type covering both;
  // later split into two on request ("separate photo report for ffe
  // and calibration certificate") — each still no checklist, just
  // vessel info + photos + sign-off. "photo_report" is kept (not
  // removed) purely so certificates already saved under the old
  // combined type still resolve/open correctly — see
  // inspectionChecklists.ts's INSPECTION_TYPES for all three entries,
  // and InspectionWorkspace.tsx's TYPE_GROUPS for why only the two new
  // ones are offered for a brand-new certificate.
  | "photo_report"
  | "ffe_photo_report"
  | "calibration_photo_report";

export type ChecklistStatus = "good" | "part" | "repair" | "na" | "";

export interface ChecklistItem {
  label: string;
  status: ChecklistStatus;
  remark: string;
}

export interface SpecialChecklistItem extends ChecklistItem {
  presetRemark: string;
}

export interface ChecklistSectionDef {
  code: string;
  name: string;
  items: string[];
  special?: { label: string; presetRemark: string }[];
  conditional?: boolean;
  hydraulicGate?: boolean;
}

export interface ChecklistSection {
  code: string;
  name: string;
  conditional: boolean;
  hydraulicGate: boolean;
  items: ChecklistItem[];
  special: SpecialChecklistItem[];
}

// One attached photo of evidence (equipment, nameplate, a defect) plus
// a caption saying what it shows — requested directly: photos "should
// have description." `data` is a base64 data URI locally; the backend
// externalizes it to a real /api/photos/... URL once saved (see
// core/photo_storage.py's externalize_photos, which recurses through
// whatever's under the certificate's `photos` field looking for
// data: URIs — it doesn't care that this is now an object instead of
// a bare string, as long as the URI itself lives under its own key).
export interface PhotoEvidence {
  data: string;
  caption: string;
}

export type EquipResult = "ok" | "expired" | "missing" | "damaged";

export interface EquipmentListItem {
  n: string;
  qty: string;
  unit: string;
  exp?: boolean;
  result: EquipResult;
  remark: string;
}

export interface IdentifiedComponent {
  typeName: string;
  serial: string;
  mfgDate: string;
  manufacturer: string;
}

export interface LoadTestRecord {
  testLoad: string;
  swlPercent: string;
  radius: string;
  duration: string;
  result: "pass" | "fail";
  testCertNo: string;
  remark: string;
}

export type CertificateStatus = "draft" | "final";

/** Full state for one certificate — mirrors the old tool's `state` object. */
export interface InspectionCertificate {
  certNo: string;
  type: EquipmentTypeKey;
  status: CertificateStatus;

  dateOfServicing: string;
  lastServicing: string;
  portServicing: string;
  kindOfServicing: "Annual" | "5-Yearly" | "Post-Repair";

  vesselName: string;
  imoNo: string;
  flag: string;
  // Classification society (DNV, BV, LR, ABS...). Optional: certificates saved
  // before it existed have none. Used by the Lifesaving Appliance analysis
  // report, which classes/flags can ask for.
  classSociety?: string;
  location: string;

  // Requested directly: "the job number creation should be...
  // assigned to be assigned to someone as how it is for other roles
  // or access" then, generalizing from Loose Gear only: "the job
  // creation number should be for all the certificate, so that all
  // certificate issued will stay under that job number and easy to
  // track, as the same vessel can be visited on different occassion
  // for different POs." Every certificate, regardless of equipment
  // type, is now tied to a real backend Job (see backend-fastapi's
  // Job model) — the vessel+PO-level record a technician must pick
  // or start before creating a new certificate of ANY kind (see
  // JobPicker.tsx). Empty for certificates that predate this feature.
  jobRef: string;

  // Boat-type fields (lifeboat / rescueboat / freefall_*)
  capacity?: string;
  boat?: IdentifiedComponent;
  release?: IdentifiedComponent;
  davit?: IdentifiedComponent;
  winch?: IdentifiedComponent;
  hydraulicFitted?: boolean;
  boatChecklist?: ChecklistSection[];
  davitChecklist?: ChecklistSection[];
  equip?: EquipmentListItem[];

  // Crane-type fields
  crane?: IdentifiedComponent & { swl: string };
  wireRope?: { typeName: string; diameter: string; length: string; certNo: string; dateInstalled: string };
  checklist?: ChecklistSection[];
  loadTest?: LoadTestRecord;

  // Firefighting-equipment fields (type === "firefighting")
  ffe?: FFEData;

  // Loose Gear & Lifting Equipment fields (type === "loosegear")
  looseGear?: LooseGearData;

  // Calibration fields (type === "calibration")
  calibration?: CalibrationData;

  // Fast Rescue Craft (FRC) Service Report fields (type ===
  // "frc_service") — see FRCServiceReportData's own comment below.
  frcServiceReport?: FRCServiceReportData;

  // Release Hook Re-installation certificate fields (type ===
  // "hook_reinstall") — see HookReinstallData's own comment below.
  hookReinstall?: HookReinstallData;

  // Gangway / Accommodation Ladder Load Test fields (type ===
  // "gangway_load_test") — see GangwayLoadTestData's own comment below.
  gangwayLoadTest?: GangwayLoadTestData;

  remarks: string;
  remarksAuto: boolean;
  outstanding: Record<string, string>;
  // Requested directly: "the uploaded photos should be used as photo
  // report attached to the final page all on one page, and should
  // have description." Was Record<string, string[]> (each entry a
  // bare base64 data URI, no way to say what a photo actually showed)
  // — now each photo carries its own caption alongside the image data,
  // still keyed by the same section ids (boatChecklist, davitChecklist,
  // checklist) so getFinalizeBlockers' per-section minimum-photo count
  // in InspectionWorkspace.tsx keeps working unchanged (it only reads
  // .length, which doesn't care what the array elements are).
  photos: Record<string, PhotoEvidence[]>;

  captainName: string;
  engineerName: string;
  captainSig: string;
  engineerSig: string;

  // Requested directly, reviewing a real CRALOG-issued certificate for
  // comparison: their statements close with one unambiguous
  // declaration — "The equipment remains FIT FOR PURPOSE: Yes / No" —
  // separate from any individual checklist item's own result. Boat/
  // crane, FFE, Calibration, and Photo Report certificates all share
  // this (see SignatureGrid in CertificatePreview.tsx); Loose Gear
  // isn't included since it already has its own per-item Pass/Fail
  // (Standard Report) or Safe-to-Use (Multiple Items) declaration —
  // adding a second, certificate-wide yes/no there would just
  // duplicate what's already being asked per item.
  //
  // Optional, not required — a certificate saved before this field
  // existed has no key for it at all in its stored payload (see
  // fromBackend in inspection.api.ts, a plain object spread), so it's
  // genuinely `undefined` at runtime for that real, already-issued
  // data, not just an unanswered "". Every reader treats undefined the
  // same as "" (unanswered) rather than assuming the field is always
  // present.
  fitForPurpose?: "" | "yes" | "no";

  savedAt: string | null;
  savedBy: string;

  // Populated from the backend (see inspection.api.ts's fromBackend) once
  // a certificate has been synced — this is the authoritative "who issued
  // this and when" for admin visibility, tied to a real user id server-side
  // rather than the free-text savedBy above. Undefined for certificates
  // that only exist in the local offline cache and haven't synced yet.
  issuedBy?: string;
  // The numeric user id behind issuedBy's display name — requested
  // directly: once a certificate is finalized, only the person who
  // originally created it may edit it further (everyone else gets the
  // view-only preview, same as someone without edit permission at all).
  // A display name string can't be compared against the logged-in
  // user's own id, so this is tracked separately.
  issuedById?: number;
  issuedAt?: string;
  // Set once the certificate has been saved to the backend at least once
  // (see inspection.api.ts). Sent back on the next save so the server can
  // detect if someone else saved a newer edit in between — see the 409
  // handling in useInspections.ts's saveCurrent.
  version?: number;
}

// FFE (Firefighting Equipment) — one incrementable row in an item
// register table (e.g. one fire extinguisher, one BA set) or a cylinder
// specification table. Keyed loosely (Record<string,string>) rather than
// a fixed interface because the actual columns vary per FFE sub-type
// (see FFESubTypeConfig.itemColumns in ffeCertTypes.ts) — a fire
// extinguisher's row doesn't have the same fields as a CO2 cylinder's.
export type FFEItemRow = Record<string, string>;

export interface FFEChecklistResult {
  no: string;
  description: string;
  result: "done" | "not_done" | "na" | "";
  comment: string;
}

// Full FFE-specific state, present only when type === "firefighting".
// Deliberately separate from the boat/crane fields above rather than
// reusing them — an FFE certificate (e.g. a fire extinguisher register)
// has nothing in common with a lifeboat's boat/davit/winch identity
// blocks. Kept on the same InspectionCertificate interface (not a
// parallel type) so the existing save/offline-queue/vessel-search
// infrastructure — all keyed on certNo, vesselName, imoNo, type, status
// — works for FFE certificates without any changes.
export interface FFEData {
  subType: string; // key into FFE_CERT_TYPES, see ffeCertTypes.ts
  certClass: string; // harmonized header's "Class" field
  placeOfService: string; // harmonized header's "Place of Service" field
  technicalValues: Record<string, string>; // keyed by FFESubTypeConfig.technicalFields[].key
  items: FFEItemRow[]; // the primary incrementable item/cylinder register
  items2: FFEItemRow[]; // second table — used by MO2 Set (set details + cylinder specs) and Pilot Ladder & Gangway Load Test (gangway deflection test data)
  checklist: FFEChecklistResult[];
  comments: string;
  // "" when unselected, or n/a for a sub-type with no FFESubTypeConfig.variants
  // (every sub-type except watermist_system today) — see FFESystemVariant's
  // own comment in ffeCertTypes.ts.
  variant: string;
}

// Calibration (type === "calibration") — built from 8 real HMZC/BTMS
// calibration certificate templates (see calibrationCertTypes.ts's own
// comment). Structurally identical to FFEData above (technical
// reference fields + two incrementable registers + comments) since the
// source templates share that same shape — kept as its own named type
// rather than reusing FFEData directly, so "this is a calibration
// certificate" stays self-documenting rather than looking like a
// mislabeled firefighting one.
export interface CalibrationData {
  subType: string; // key into CALIBRATION_CERT_TYPES, see calibrationCertTypes.ts
  certClass: string; // harmonized header's "Class" field
  placeOfService: string; // harmonized header's "Place of Service" field
  technicalValues: Record<string, string>; // keyed by CalibrationSubTypeConfig.technicalFields[].key
  items: FFEItemRow[]; // "Unit(s) Under Test" register
  items2: FFEItemRow[]; // the calibration results/readings register
  // Requested directly: "on all calibration certificate, before the
  // comment, create a section for next calibration date" — an explicit
  // due-date field, distinct from the validityYears-derived "valid for
  // One/Two Years from date of issue" line every sub-type already
  // prints (CalibrationSubTypeConfig.validityYears), since a next-due
  // date can be scheduled/adjusted independently of that default term.
  nextCalibrationDate: string;
  comments: string;
}

// Loose Gear & Lifting Equipment (type === "loosegear") — built from
// three of HMZC's real LOLER 1998 "Report of Thorough Examination"
// templates (Downloads/Report of Thorough Inspection*.docx), preserved
// as three separate selectable sub-types rather than merged into one
// shape — each is a genuinely different form with its own field set,
// the same reason FFE offers ~20 distinct sub-types instead of forcing
// every fire safety certificate through one layout (see ffeCertTypes.ts).
export type LooseGearYesNo = "yes" | "no" | "";

export type LooseGearSubTypeId =
  | "visual_certificate" | "standard_report" | "multiple_items"
  // LEEA-030.1b4 "Report of Thorough Examination - Unsafe": the same form
  // as standard_report (LEEA-030.1a4) printed with the red UNSAFE
  // watermark. Shares standard_report's data object (`standardReport`).
  | "unsafe_report"
  // Requested directly: add HMZC's Load Test / NDT (MPI, PT, RT, UT, VT, ET)
  // report templates as part of Loose Gear & Lifting Equipment, styled
  // after a real reference report (dense bordered grid) — see
  // NDTCommonData/NDTFooterData below and each type's own interface.
  | "load_test" | "mpi" | "pt" | "rt" | "ut" | "vt" | "et"
  // Requested directly: "the defect report should be separate, it
  // should not merge with the multiple items list" — first tried as a
  // page-level split within a Multiple Items certificate; the actual
  // ask was for a genuinely independent, separately-selectable
  // certificate (own Report Type entry, own certificate number, own
  // sign-off), not something nested inside Multiple Items' own data at
  // all. See LooseGearDefectReportData's own comment.
  | "defect_report";

// The LOLER 1998 statutory yes/no questions and defect/sign-off block
// — still used by the legacy Visual Certificate template below
// (kept renderable for any certificate already saved with it, but no
// longer selectable for new ones — see LOOSE_GEAR_SUB_TYPES in
// inspectionHelpers.ts). Standard Report used to share this block
// word-for-word; requested directly, it now has its own simpler
// free-text examination-details/pass-fail shape instead (see
// LooseGearStandardReportData's own comment).
export interface LooseGearStatutoryAnswers {
  firstExaminationAfterInstall: LooseGearYesNo;
  installedCorrectly: LooseGearYesNo; // only meaningful if firstExaminationAfterInstall is "yes"
  examinedWithin6Months: LooseGearYesNo;
  examinedWithin12Months: LooseGearYesNo;
  inAccordanceWithScheme: LooseGearYesNo;
  afterExceptionalCircumstances: LooseGearYesNo;
  defectDescription: string; // "If none state NONE"
  existingOrImminentDanger: LooseGearYesNo; // *reportable defect, per the statutory form's own note
  couldBecomeDangerBy: string; // date, if a defect isn't yet but could become dangerous
  repairParticulars: string;
  testsCarriedOut: string;
  observations: string;
  safeToOperate: LooseGearYesNo;
}

// Template 1 — "Visual Certificate of Thorough Examination", HMZC's own
// branded single-item form (Downloads/Report of Thorough Inspection.docx).
export interface LooseGearVisualCertData {
  clientOwner: string;
  site: string;
  siteLocation: string;
  chargeCodeOrderNo: string;
  poJobNo: string;
  colorCode: string;
  inspectionType: string;
  standard: string; // e.g. "BS EN 14492, EN12385 LOLER 1998 S.I.2307"
  itemSerialNo: string;
  itemDescription: string;
  swl: string;
  itemLocation: string;
  previousCertificateNo: string;
  manufacturer: string;
  previousInspectionDate: string;
  testDate: string;
  ecDeclarationAvailable: LooseGearYesNo;
  ceMarkVisible: LooseGearYesNo;
  statutory: LooseGearStatutoryAnswers;
  reportedByNameAndQualifications: string;
  authenticatedByName: string;
  nextExaminationDue: string;
  employerNameAddress: string;
}

// Template 2 — "Report of Thorough Examination". Requested directly:
// "change the thorough examination report to this type and style" —
// an attached reference ("Test & Tag" branded "Report of Thorough
// Examination of Lifting Equipment", LOLER 1998) replaced the previous
// LOLER-statutory-questions layout (still used by the legacy Visual
// Certificate template below) with this simpler customer/site/
// examination-type header, an equipment ID block, free-text
// examination details (rather than yes/no statutory questions), and a
// single PASS/FAIL result — no statutory declaration section at all.
// LEEA-030.1a4 asks "Was the examination carried out: within 6 months /
// within 12 months / in accordance with an examination scheme / after
// exceptional circumstances" plus "first examination after installation" -
// one choice here drives all of those tick boxes (see leeaExamFlags in
// data/leeaReports.ts). "standard" is the older generic option, kept so
// reports saved before the LEEA forms still open.
export type LooseGearExaminationType = "" | "initial" | "6monthly" | "12monthly" | "standard" | "under_scheme" | "exceptional";

export interface LooseGearStandardReportData {
  customerDetails: string;
  siteAddress: string;
  dateOfExamination: string;
  // Requested directly: "look at this [BDA Technical Guide] at the
  // report section and include section where needed" — LOLER Schedule
  // 1 item 11 requires its own "date of the report", distinct from the
  // date the examination itself was carried out (items 4/8f) — the
  // BDA's own example RTE (Appendix 05) shows these as two separate
  // date fields.
  dateOfReport: string;
  examinationType: LooseGearExaminationType;
  jobNo: string;
  prevExamDate: string;
  nextExamDate: string;
  // LOLER Schedule 1 item 6(b): "(if such be the case) that it has
  // been installed correctly and would be safe to operate" — only
  // meaningful when examinationType is "initial" (item 6 only applies
  // "in relation to the first thorough examination... after
  // installation or after assembly at a new site"); see
  // StandardReportForm/StandardReportPage for the conditional display.
  installedCorrectly: LooseGearYesNo;

  idNo: string;
  description: string;
  modelDetails: string;
  // Requested directly: "the items serial number can be about 20 for
  // 1 set of certificate" — one Standard Report can cover a whole
  // batch of identical items (same description/model/manufacturer/
  // SWL/EWL, examined together on the same visit) rather than always
  // exactly one, so this holds a list of serial numbers instead of a
  // single one. No fixed cap — "about 20" is the typical scale, not a
  // hard limit.
  serialNos: string[];
  manufacturer: string;
  prvFitted: LooseGearYesNo; // Pressure/Proof Relief Valve fitted, as printed on the reference form
  mfgDate: string;
  itemLocation: string;
  swl: string;
  ewl: string; // Excess Working Load, as printed on the reference form
  // Requested directly, from the BDA guide: WLL (Working Load Limit)
  // is established as MBL/FoS — the guide's own example RTE records
  // the Minimum Breaking Load alongside SWL for exactly this reason
  // (it's the figure SWL/WLL was calculated FROM), and repeatedly
  // recommends recording the Factor of Safety used on the certificate
  // itself ("The BDA further recommends that the Factor of Safety
  // used to calculate WLLs... is added to the certificate").
  mbl: string; // Minimum Breaking Load
  factorOfSafety: string; // e.g. "5:1" or "3:1" — see BS EN 16228's own FoS guidance

  examinationCarriedOut: string; // "Type of Examination/Test Carried Out" — e.g. "Thorough Examination"
  examinationResult: string; // "Examination Result / Equipment Status" — free text, e.g. "Satisfactory"
  safeForUse: LooseGearYesNo;
  defectsImmediate: string; // (A) defects needing attention to prevent immediate failure
  // LOLER Schedule 1 item 8(a)'s own sub-question — the BDA guide flags
  // this explicitly: a defect that IS an immediate danger to persons
  // must be reported to the enforcing authority, a materially
  // different consequence than one merely "kept under observation"
  // (defectsObservation below), so this needs its own explicit
  // Yes/No rather than being inferred from free text.
  defectImmediateDanger: LooseGearYesNo;
  defectsObservation: string; // (B) defects to keep under observation / parts required
  testsCarriedOut: string;
  additionalComments: string;

  result: "" | "pass" | "fail";

  // LEEA-030.1a4 / 1b4 fields the earlier layout had no place for. Optional
  // so reports saved before the LEEA forms still type-check and open (read
  // through the helpers in data/leeaReports.ts, which default them).
  defectDangerByDate?: string; // "could become a danger ... YES by:" date
  repairParticulars?: string; // "Particulars of any repair, renewal or alteration required"
  reportedByQualifications?: string; // "Name & Qualifications of person making this report"
  authenticatedByName?: string; // "Name of person signing or authenticating this report on behalf of the author"
  authenticatedByRole?: string;
  authenticatedBySig?: string; // their own signature; unused when the inspector authenticates (see leeaSigners)
  reporterEmployer?: string; // "Name and address of employer of persons making and authenticating this report"
}

// Template 3 — "Report of Thorough Examination (Multiple Items)", the
// register variant for a batch of loose gear (shackles etc.) inspected
// on the same visit (Downloads/Report of Thorough Inspection (multiple
// items)*.docx). One abbreviated row per item, not a full statutory
// declaration each — that per-item depth is what templates 1 and 2 are
// for; this is deliberately the register's own, lighter shape.
export interface LooseGearRegisterRow {
  serialNo: string;
  description: string;
  swl: string;
  manufacturer: string;
  // Requested directly: "change *result* to (status) and move it to
  // the end close to safe to use" — field NAME kept as `result` so
  // already-saved registers don't lose this value (only the printed/
  // typed LABEL changes to "Status" and its column position moves,
  // both purely render-order concerns in LooseGearForm.tsx/
  // CertificatePreview.tsx/certificateDocxExport.ts, not this type).
  // Was free text ("Satisfactory"/"Unsatisfactory"); now one of the
  // LOOSE_GEAR_STATUS_CODES short codes (ND/SDR/NF/OBS) — a code of
  // "SDR" or "OBS" is what ties a row to a separately-issued Defect
  // Report certificate (see LooseGearDefectReportData) covering this
  // register.
  result: string;
  certNoTestDate: string;
  itemLocation: string;
  typeOfInspection: string;
  nextInspectionDate: string;
  safeToUse: LooseGearYesNo;
  // LEEA-030.1c4 columns the earlier register had no place for. Optional so
  // registers saved before the LEEA form still open.
  lastExamDate?: string; // "Date of Last Thorough Examination"
  mfgDate?: string; // "Date of Manufacture (if known)"
  reason?: LooseGearReasonForInspection; // per-row "Reason for Examination" A-E
  testDetails?: string; // "Details of any Test"
}

// The source form's own legend: Installation (A) / 6 Monthly (B) /
// 12 Monthly (C) / Written Scheme (D) / Exceptional Circumstance (E) —
// one code for the whole register, not per row, matching how it's laid
// out as a single key/legend table in the source document.
export type LooseGearReasonForInspection = "" | "installation" | "6monthly" | "12monthly" | "written_scheme" | "exceptional";

export interface LooseGearMultipleItemsData {
  jobPoNo: string;
  inspectedBy: string;
  colourCode: string;
  reasonForInspection: LooseGearReasonForInspection;
  rows: LooseGearRegisterRow[];
  // LEEA-030.1c4 header fields. Optional (older saved registers lack them).
  customerNo?: string;
  dateOfExamination?: string; // "Date of this Thorough Examination"
  dateOfReport?: string;
  employerNameAddress?: string; // "Name & Address of the employer for whom the examination was made"
  premisesAddress?: string; // "Address of the premises at which the examination was made"
  reportedByQualifications?: string; // "Name & qualifications of the person making this report"
  authenticatedByName?: string; // "Name of the person signing or authenticating this report"
  authenticatedByRole?: string;
  authenticatedBySig?: string; // same rule as LooseGearStandardReportData
}

// Template — "Defect Report", from a real reference form (LEEA-030.1d
// "Report of Thorough Examination — Defect Report List", Version 3, May
// 2023). Requested directly: "the defect report should be separate, it
// should not merge with the multiple items list" — first built nested
// inside LooseGearMultipleItemsData, sharing that certificate's own
// certificate number; the actual ask was for this to be a genuinely
// independent, separately-selectable certificate (its own Report Type
// entry, own certificate number, own sign-off) that can name ANY
// Thorough Examination report by number, same as the real paper form —
// not just the one it happens to be attached to.
export interface LooseGearDefectRow {
  equipmentIdNo: string; // "Equipment Identification Number"
  equipmentDescription: string;
  defectiveParts: string; // "Identification of Defective Parts"
  // "Is the defect an existing or imminent danger" — the source form's
  // own footnote: "*If yes must be reported to HSE."
  immediateDanger: LooseGearYesNo;
  whenBecomesDanger: string; // "If not Immediate Danger, when will it become a danger without rectification"
  repairParticulars: string; // "Particulars of Any Repair, Renewal or Alteration to Remedy the Defects"
}

export interface LooseGearDefectReportData {
  // "This defect report refers to the equipment listed on the Thorough
  // Examination report number: [FORMTEXT]" — the source form's own
  // free-text field, so this can name any already-issued report, not
  // necessarily one from the same certificate.
  referencedReportNo: string;
  defects: LooseGearDefectRow[];
  defectObservations: string; // "Observations / additional comments relative to this thorough examination"
}

// Templates 4-9 — Load Test Report, MPI/PT/RT/UT/VT/ET NDT certificates
// (HMZC's own QA/HMS document templates). The top identity block (Client/
// Manufacturer/Object of control/PO no./Procedure reference/Drawing no./
// Extent of testing/Acceptance standard/Operator) is worded identically
// across all six NDT methods, so it's factored out here rather than
// repeated six times — Report no./Date of testing/Vessel/IMO are NOT
// duplicated here, they're cert.certNo/cert.dateOfServicing/
// cert.vesselName/cert.imoNo, same convention every other equipment type
// already uses. The second "material" block (Material type/Surface/
// Groove-geometry/Welding process/Welder's ID/Object temperature) is
// worded identically for MPI/PT/UT/ET only — RT and VT each swap a
// couple of fields for their own equivalents, so those two keep their
// own accurately-named fields instead of forcing a shared shape.
export interface NDTCommonData {
  client: string;
  manufacturer: string;
  objectOfControl: string;
  poNo: string;
  procedureReference: string;
  drawingNo: string;
  extentOfTesting: string;
  acceptanceStandard: string;
  operator: string;
}

// Shared footer across all six NDT methods (not Load Test, which has its
// own simpler remarks/witness-signature ending). The report's own photo
// reuses the existing top-level `photos` dict under a fixed key (see
// NDT_PHOTO_KEY in inspectionHelpers.ts) — same convention
// PhotoReportForm.tsx already uses for its own single photo slot.
// Signatures reuse the existing captainName/captainSig (relabeled
// "Approved By") and engineerName/engineerSig (relabeled "Operator/
// Technician") fields on InspectionCertificate — same convention
// VisualCertPage/MultipleItemsPage already use with their own relabeled
// "Master"/"Inspector".
export interface NDTFooterData {
  findingsStatement: string;
  serialNo: string;
  repairsMarkedOnObject: boolean;
  repairsMarkedOnSketch: boolean;
}

export interface MPIData {
  common: NDTCommonData;
  materialType: string;
  surface: string;
  grooveGeometry: string;
  weldingProcess: string;
  weldersId: string;
  objectTemperature: string;
  method: "" | "prods" | "yoke" | "other";
  methodSMax: string; // S max (mm), for Prods/Yoke
  current: "" | "ac" | "dc";
  fieldStrength: string;
  mediumWetDry: "" | "wet" | "dry";
  mediumType: "" | "black" | "fluorescent";
  contrastColour: string;
  fieldIndicator: string;
  magnetizedFor: "" | "longitudinal" | "transverse" | "both";
  footer: NDTFooterData;
}

export interface PTData {
  common: NDTCommonData;
  materialType: string;
  surface: string;
  grooveGeometry: string;
  weldingProcess: string;
  weldersId: string;
  objectTemperature: string;
  penetrantType: string;
  applicationMethod: string;
  fluorescent: LooseGearYesNo;
  penetrantRemover: "" | "water" | "emulsifier" | "solvent";
  developer: "" | "dry_powder" | "solution_water" | "suspension_water" | "powder_solvent";
  penetrationTime: string;
  developingTime: string;
  footer: NDTFooterData;
}

export interface RTData {
  common: NDTCommonData;
  materialType: string;
  thickness: string;
  jointWeldType: string;
  weldingProcess: string;
  weldersId: string;
  technique: "" | "swsi" | "dwsi" | "dwdi";
  sourceType: string;
  focalSpotSize: string;
  kvOrCurie: string;
  maOrExposureTime: string;
  sourceToFilmDistance: string;
  screens: string;
  filmTypeOrDetector: string;
  densityRange: string;
  iqiType: string;
  sensitivityAchieved: string;
  numberOfExposures: string;
  viewingConditions: string;
  // Repeating rows, editable like Calibration's ItemTable — column keys:
  // filmImageNo, weldLocation, indicationType, size, evaluation.
  indications: Record<string, string>[];
  footer: NDTFooterData;
}

export interface UTData {
  common: NDTCommonData;
  materialType: string;
  surface: string;
  grooveGeometry: string;
  weldingProcess: string;
  weldersId: string;
  objectTemperature: string;
  instrumentTypeModel: string;
  instrumentSerialNo: string;
  calibrationDueDate: string;
  referenceBlock: string;
  probeType: string;
  probeFrequency: string;
  probeAngle: string;
  probeSize: string;
  couplant: string;
  scanningTechnique: "" | "contact" | "immersion";
  referenceLevel: string;
  scanningSensitivity: string;
  recordingLevel: string;
  reportingLevel: string;
  scanCoverage: string;
  beamAngleCheck: string;
  // Column keys: indNo, weldLocation, length, amplitude, depth, evaluation.
  indications: Record<string, string>[];
  footer: NDTFooterData;
}

export interface VTData {
  common: NDTCommonData;
  materialType: string;
  jointWeldType: string;
  surfaceCondition: string;
  weldingProcess: string;
  weldersId: string;
  stageOfInspection: "" | "pre_weld" | "in_process" | "final";
  illuminationLevel: string;
  viewingDistanceAngle: string;
  aidsUsed: string;
  directOrRemote: "" | "direct" | "remote";
  // Column keys: itemNo, locationWeld, observation, evaluation.
  observations: Record<string, string>[];
  footer: NDTFooterData;
}

export interface ETData {
  common: NDTCommonData;
  materialType: string;
  surface: string;
  grooveGeometry: string;
  weldingProcess: string;
  weldersId: string;
  objectTemperature: string;
  instrumentTypeModel: string;
  instrumentSerialNo: string;
  calibrationDueDate: string;
  referenceStandardBlock: string;
  probeType: string;
  frequency: string;
  gain: string;
  phaseAngle: string;
  scanCoverage: string;
  scanSpeed: string;
  // Column keys: indNo, weldLocation, signalAmplitude, phaseAngle, evaluation.
  indications: Record<string, string>[];
  footer: NDTFooterData;
}

// Load Test Report — structurally its own thing (SOLAS/LSA regulation
// reference, a fixed A-G³ load-calculation table, a simpler remarks +
// two-witness sign-off), not sharing NDTCommonData/NDTFooterData with
// the six NDT methods above. Vessel/IMO reuse cert.vesselName/cert.imoNo
// as usual. Signatures reuse captainName/captainSig (relabeled "RO/Class
// Witness") and engineerName/engineerSig (relabeled "Test Witness").
export interface LoadTestRow {
  label: string; // "A", "B", "C", "D", "E", "F", "G¹", "G²", "G³"
  description: string;
  value: string; // Kg / Lbs / Bar, as applicable
}

export interface LoadTestData {
  typeOfLsaEquipment: string;
  lsaLocationOnboard: string;
  rows: LoadTestRow[];
  remarks: string;
}

// vesselName/imoNo/certNo/dateOfServicing/location live on
// InspectionCertificate itself (same convention FFE already uses) —
// only the sub-type actually selected has its data object populated.
export interface LooseGearData {
  subType: LooseGearSubTypeId;
  visualCert?: LooseGearVisualCertData;
  standardReport?: LooseGearStandardReportData;
  multipleItems?: LooseGearMultipleItemsData;
  loadTest?: LoadTestData;
  mpi?: MPIData;
  pt?: PTData;
  rt?: RTData;
  ut?: UTData;
  vt?: VTData;
  et?: ETData;
  defectReport?: LooseGearDefectReportData;
}

// ---- Fast Rescue Craft (FRC) Service Report — its own equipment type
// (type === "frc_service", kind: "frcservice" — see
// inspectionChecklists.ts's INSPECTION_TYPES entry), listed as its own
// subsection under Lifesaving Appliances (TYPE_GROUPS in
// InspectionWorkspace.tsx) rather than nested inside Rescue Boat. See
// data/frcServiceReport.ts for the fixed component/check-item lists. ----
export type FRCServiceType = "installation" | "replacement" | "";
export type FRCCheckAnswer = "yes" | "no" | "na" | "";

export interface FRCComponentRow {
  key: string; // one of FRC_COMPONENT_ROWS' own keys (data/frcServiceReport.ts)
  oldSerial: string;
  newSerial: string;
  qty: string;
  expiry: string;
}

export interface FRCSparePartRow {
  description: string;
  partNo: string;
  qty: string;
  unit: string;
}

export interface FRCServiceReportData {
  // Always "frc_service" — kept even though `frc_service` is now its
  // own EquipmentTypeKey (no further sub-types of its own, unlike ffe/
  // loosegear/calibration), just for consistency with every other
  // per-kind data object here carrying its own subType field.
  subType: "frc_service";
  serviceType: FRCServiceType;
  attendingEngineer: string;
  nextServiceDue: string;
  clientOwner: string;
  vesselType: string;
  contactPerson: string;
  frcMakeModel: string;
  hullSerialNo: string;
  manufacturer: string;
  yearOfManufacture: string;
  seatingCapacity: string;
  davitLaunchingAppliance: string;
  dateOfLastService: string;
  classFlag: string;
  components: FRCComponentRow[];
  checks: Record<string, FRCCheckAnswer>;
  findingsRemarks: string;
  recommendations: string;
  spareParts: FRCSparePartRow[];
  // Engineer name/signature reuse cert.engineerName/engineerSig, same
  // as every other certificate type's technician role — only the
  // "Client Representative" side (this template's second signer, in
  // place of the usual Master/Captain) needs its own fields here.
  clientRepName: string;
  clientRepSig: string;
}

// ---- Release Hook Re-installation Certificate — its own equipment
// type (type === "hook_reinstall", kind: "hookreinstall" — see
// inspectionChecklists.ts's INSPECTION_TYPES entry), listed under
// Lifesaving Appliances (TYPE_GROUPS in InspectionWorkspace.tsx)
// alongside the boat types and the FRC Service Report. Built from
// HMZC's own HMZC_Hook_Reinstallation_Certificate.docx; see
// data/hookReinstall.ts for the fixed component/check lists. ----
export type HookCraftType = "conventional" | "rescue" | "freefall" | "";
export type HookCheckAnswer = "yes" | "no" | "na" | "";
export type HookOutcome = "satisfactory" | "not_satisfactory" | "";

export interface HookComponentRow {
  key: string; // one of HOOK_COMPONENT_ROWS' own keys (data/hookReinstall.ts)
  oldSerial: string;
  newSerial: string;
  // The revised template dropped the Qty / Next Due columns. Kept optional
  // only so certificates saved under the earlier layout still load.
  qty?: string;
  nextDue?: string;
}

// The proof-load ("Load Test") block. All numeric fields are free text
// (a technician may write "1,250" or "1250 kg"); computeHookLoad parses
// them for the derived total mass / test load.
export interface HookLoadTestData {
  craftMass: string;
  personsCount: string;
  personMass: string;
  equipmentMass: string;
  jibSwl: string;
  loadCellId: string;
  loadCellCertNo: string;
  loadCellCertExpiry: string;
  loadMethods: string[]; // keys of HOOK_LOAD_METHODS
}

// The "Hook Load Test Report" (HMZC's Hook_Test_Report_3.5t.docx): a proof
// load done with the HYDRAULIC HOOK TESTER (a cylinder + calibrated gauge,
// pressure derived from the cylinder's rating plate). Shown, printed and
// exported only when "Hook tester" is ticked under the certificate's Load Test
// "Load applied by" (see HOOK_LOAD_METHODS) — see data/hookTester.ts for the
// pressure calculation and its defaults.
export type HookTesterResult = "pass" | "fail" | "";

export interface HookTesterReport {
  // 1. Equipment tested
  clientVessel: string;
  equipment: string;
  hookMakerType: string;
  hookSerialCertNo: string;
  swl: string; // tonnes
  dateOfTest: string;
  placeOfTest: string;
  // 2. Test equipment
  cylinderModel: string;
  cylinderSerialDate: string;
  cylinderCapacity: string; // tonnes, from the rating plate
  ratedPressure: string; // bar, from the rating plate
  gaugeRange: string;
  gaugeMake: string;
  gaugeSerialNo: string;
  gaugeCertNo: string;
  gaugeCertExpiry: string;
  pumpFrame: string;
  // 3/4. Test load, procedure and record
  testFactor: string; // × SWL — "2.0" is the standard proof factor
  holdMinutes: string;
  gaugeReadings: Record<string, string>; // keyed by stage % ("25" | "50" | "75" | "100")
  // 5. Results
  pressureStart: string;
  pressureEnd: string;
  visualConfirmed: boolean;
  releaseConfirmed: boolean;
  ndt: string;
  result: HookTesterResult;
  // 7. Sign-off (the tester's name/signature are the certificate's engineer)
  company: string;
  testDate: string;
  witnessedBy: string;
  witnessDate: string;
}

export interface HookReinstallData {
  // Always "hook_reinstall" — same convention as FRCServiceReportData.subType.
  subType: "hook_reinstall";
  attendingEngineer: string;
  nextServiceDue: string;
  clientOwner: string;
  vesselType: string;
  contactPerson: string;
  craftType: HookCraftType;
  craftMakeModel: string;
  hullSerialNo: string;
  manufacturer: string;
  yearOfManufacture: string;
  seatingCapacity: string;
  davitLaunchingAppliance: string;
  hookMakeModel: string;
  hookType: string; // "On-load release" | "Off-load release only" (see HOOK_TYPES)
  // Not in the source template — added because the hook's own approval
  // and the servicing company's authorisation are what an auditor or
  // port-state inspector asks for first on a release-gear job.
  hookApprovalCertNo: string;
  serviceProviderApprovalRef: string;
  // Retired by the revised template (Date of Last Service / Class-Flag). Kept
  // optional only so certificates saved under the earlier layout still load.
  dateOfLastService?: string;
  classFlag?: string;
  removedFor: string[]; // keys of HOOK_REMOVAL_REASONS
  removedForOther: string;
  components: HookComponentRow[];
  checks: Record<string, HookCheckAnswer>; // keyed by HOOK_CHECK_GROUPS/HOOK_LOAD_CHECKS keys
  checkRemarks: Record<string, string>;
  loadTest: HookLoadTestData;
  // The hook-tester report — only used when the load test was done with the
  // hook tester. Optional so certificates saved before it existed still load.
  hookTester?: HookTesterReport;
  // Overall result — not in the source template, which only had
  // per-check answers and left "did this pass" to be inferred.
  outcome: HookOutcome;
  findingsRemarks: string;
  recommendations: string;
  // Engineer name/signature reuse cert.engineerName/engineerSig, same
  // as every other certificate type — only the Client Representative
  // needs its own fields (this template's second signer).
  clientRepName: string;
  clientRepSig: string;
}

// ---- Gangway / Accommodation Ladder Load Test — its own equipment
// type (type === "gangway_load_test", kind: "gangwayloadtest" — see
// inspectionChecklists.ts's INSPECTION_TYPES entry), listed under
// Lifting Appliances (TYPE_GROUPS in InspectionWorkspace.tsx)
// alongside crane/loosegear. See data/gangwayLoadTest.ts for the fixed
// inspection-result statement. ----
export type GangwayResult = "satisfactory" | "not_satisfactory" | "";

export interface GangwayLoadTestData {
  manufacturer: string;
  typeModel: string;
  serialNumber: string;
  gangwayLength: string;
  gangwayWidth: string;
  swl: string;
  testLoad: string;
  testAngle: string;
  loadTestMethod: string;
  testLoadApplied: string;
  testDuration: string;
  testEquipment: string;
  calibrationCertNo: string;
  calibrationDueDate: string;
  result: GangwayResult;
}

export interface EquipmentTypeConfig {
  kind: "boat" | "crane" | "ffe" | "loosegear" | "calibration" | "photoreport" | "frcservice" | "hookreinstall" | "gangwayloadtest";
  typeName: string;
  label: string;
  statementIntro?: string;
  remarksTemplate?: (location: string) => string;
  sideOptions?: string[];
  boatTitle?: string;
  boatSections?: ChecklistSectionDef[];
  davitTitle?: string;
  davitSections?: ChecklistSectionDef[];
  equipListTitle?: string;
  equipItems?: { n: string; qty: string; unit: string; exp?: boolean }[];
  checklistTitle?: string;
  checklistSections?: ChecklistSectionDef[];
  divisionNote?: string;
  // Minimum photos required per checklist section before a certificate
  // can be finalized — keyed by the same keys used in
  // InspectionCertificate.photos ("boatChecklist", "davitChecklist",
  // "checklist"). Previously the UI only said "(required before
  // finalizing)" in text with nothing actually checking it — see
  // handleSave's enforcement in InspectionWorkspace.tsx. These specific
  // counts are a reasonable starting point, not confirmed HMZC policy —
  // adjust per section once HMZC specifies real minimums per equipment
  // type.
  minPhotos?: Record<string, number>;
}
