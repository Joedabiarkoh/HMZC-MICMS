import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import VesselMatchPrompt from "./VesselMatchPrompt";

vi.mock("../services/inspection.api", () => ({
  matchVessels: vi.fn(async () => [{ vessel_name: "OCEAN STAR", imo_no: "9811000", imo_conflict: false }]),
}));

describe("VesselMatchPrompt", () => {
  it("asks and fills the details on file when confirmed", async () => {
    const onApply = vi.fn();
    render(<VesselMatchPrompt vesselName="ocean star" imoNo="" onApply={onApply} />);
    fireEvent.click(await screen.findByText(/Yes, same vessel/, undefined, { timeout: 3000 }));
    expect(onApply).toHaveBeenCalledWith("OCEAN STAR", "9811000");
  });

  it("goes away when told it is a different vessel", async () => {
    render(<VesselMatchPrompt vesselName="ocean star" imoNo="" onApply={vi.fn()} />);
    fireEvent.click(await screen.findByText(/No, different vessel/, undefined, { timeout: 3000 }));
    await waitFor(() => expect(screen.queryByText(/Is this the same vessel/)).toBeNull());
  });

  it("stays quiet when the typed details already match", async () => {
    render(<VesselMatchPrompt vesselName="OCEAN STAR" imoNo="9811000" onApply={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 1000));
    expect(screen.queryByText(/Is this the same vessel/)).toBeNull();
  });
});
