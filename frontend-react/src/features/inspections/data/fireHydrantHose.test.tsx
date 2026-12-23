import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import CertificatePreview from "../components/CertificatePreview";
import FFEForm from "../components/FFEForm";
import { INSPECTION_TYPES } from "./inspectionChecklists";
import { freshCertificate, freshFFEState } from "./inspectionHelpers";
import { reportTypeLabel } from "./groupCertificatesByVessel";

vi.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

function hydrantCert() {
  const cert = freshCertificate("firefighting", new Set());
  cert.vesselName = "MV TEST";
  cert.ffe = {
    ...freshFFEState("fire_hydrant_hose"),
    items: [{ hydrantNo: "H-01", location: "Main deck port", hoseDiaLength: "50 / 15", hydrantSize: "50", pressure: "7.2", valve: "Yes", leakFree: "Yes", workDone: "I, PT, O", remarks: "Good" }],
  };
  return cert;
}

describe("Fire Hydrants & Fire Hoses certificate", () => {
  it("is named in the certificate list", () => {
    expect(reportTypeLabel(hydrantCert())).toBe("Firefighting Equipment — Fire Hydrants & Fire Hoses");
  });

  it("prints the statement, work codes, hydrant table and sign-off", () => {
    const text = render(<CertificatePreview cert={hydrantCert()} config={INSPECTION_TYPES.firefighting} />).container.textContent || "";
    for (const s of [
      "FIRE HYDRANTS & FIRE HOSES", "MSC.1/Circ.1432 as amended by MSC.1/Circ.1516", "RL = Rubber-lined",
      "Fire Hydrants & Fire Hoses", "MSC.1/Circ.1432 §7.1.3", "Location (as per Fire Control Plan)", "Pressure measured at hydrant (bar)",
      "H-01", "Main deck port", "I, PT, O", "Master", "Technician",
    ]) expect(text).toContain(s);
  });

  it("is offered on the FFE form with every column of the template", () => {
    const root = render(<FFEForm current={hydrantCert()} updateField={() => {}} openCertificate={() => {}} />).container;
    expect((root.querySelector("#ffe-subtype") as HTMLSelectElement).value).toBe("fire_hydrant_hose");
    const headers = Array.from(root.querySelectorAll("th")).map((h) => h.textContent);
    expect(headers).toEqual(expect.arrayContaining([
      "Hydrant No", "Location (as per Fire Control Plan)", "Hose Dia. (mm) / Length (m)", "Hydrant Size (mm)",
      "Pressure measured at hydrant (bar)", "Valve opens / closes", "Leak-free", "Work done", "Remarks",
    ]));
  });
});
