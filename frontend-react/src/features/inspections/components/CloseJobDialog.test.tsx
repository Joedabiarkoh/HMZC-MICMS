import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CloseJobDialog from "./CloseJobDialog";
import * as jobsApi from "../services/jobs.api";

// Requested directly: when a job is closed, ask for the check sheet used on
// board and the service report. These pin down that they are requested (both
// slots shown), uploaded before the job closes, and that closing without them
// is still possible but never silently skips an upload that was chosen.

vi.mock("../services/jobs.api", async () => {
  const actual = await vi.importActual<typeof import("../services/jobs.api")>("../services/jobs.api");
  return {
    ...actual,
    listJobAttachments: vi.fn(),
    uploadJobAttachment: vi.fn(),
    closeJob: vi.fn(),
  };
});

const api = vi.mocked(jobsApi);
const job = { job_no: "JOB-1" } as jobsApi.Job;
const pdf = (name: string) => new File(["x"], name, { type: "application/pdf" });

beforeEach(() => {
  vi.clearAllMocks();
  api.listJobAttachments.mockResolvedValue([]);
  api.uploadJobAttachment.mockResolvedValue({} as jobsApi.JobAttachment);
  api.closeJob.mockResolvedValue(job);
});

describe("CloseJobDialog", () => {
  it("requests both the check sheet and the service report", async () => {
    render(<CloseJobDialog jobNo="JOB-1" onCancel={vi.fn()} onClosed={vi.fn()} />);
    expect(screen.getByLabelText("Check sheet used on board")).toBeInTheDocument();
    expect(screen.getByLabelText("Service report")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close without documents/i })).toBeInTheDocument();
    await waitFor(() => expect(api.listJobAttachments).toHaveBeenCalledWith("JOB-1"));
  });

  it("closes without documents when none are attached, and uploads nothing", async () => {
    const onClosed = vi.fn();
    render(<CloseJobDialog jobNo="JOB-1" onCancel={vi.fn()} onClosed={onClosed} />);
    await waitFor(() => expect(screen.getByRole("button", { name: /close without documents/i })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /close without documents/i }));
    await waitFor(() => expect(onClosed).toHaveBeenCalledWith(job));
    expect(api.uploadJobAttachment).not.toHaveBeenCalled();
  });

  it("uploads both documents before closing the job", async () => {
    const onClosed = vi.fn();
    render(<CloseJobDialog jobNo="JOB-1" onCancel={vi.fn()} onClosed={onClosed} />);
    await waitFor(() => expect(api.listJobAttachments).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Check sheet used on board"), { target: { files: [pdf("cs.pdf")] } });
    fireEvent.change(screen.getByLabelText("Service report"), { target: { files: [pdf("sr.pdf")] } });
    fireEvent.click(await screen.findByRole("button", { name: /attach & close job/i }));
    await waitFor(() => expect(onClosed).toHaveBeenCalled());
    expect(api.uploadJobAttachment).toHaveBeenNthCalledWith(1, "JOB-1", expect.any(File), "Check sheet");
    expect(api.uploadJobAttachment).toHaveBeenNthCalledWith(2, "JOB-1", expect.any(File), "Service report");
    expect(api.uploadJobAttachment.mock.invocationCallOrder[1]).toBeLessThan(api.closeJob.mock.invocationCallOrder[0]);
  });

  it("does not close the job when an upload fails", async () => {
    api.uploadJobAttachment.mockRejectedValue({ response: { data: { detail: "File type not allowed" } } });
    const onClosed = vi.fn();
    render(<CloseJobDialog jobNo="JOB-1" onCancel={vi.fn()} onClosed={onClosed} />);
    await waitFor(() => expect(api.listJobAttachments).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText("Check sheet used on board"), { target: { files: [pdf("cs.exe")] } });
    fireEvent.click(await screen.findByRole("button", { name: /save what i added & close/i }));
    expect(await screen.findByText("File type not allowed")).toBeInTheDocument();
    expect(api.closeJob).not.toHaveBeenCalled();
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("treats documents already on the job as attached", async () => {
    api.listJobAttachments.mockResolvedValue([
      { id: 1, label: "Check sheet" } as jobsApi.JobAttachment,
      { id: 2, label: "Service report" } as jobsApi.JobAttachment,
    ]);
    render(<CloseJobDialog jobNo="JOB-1" onCancel={vi.fn()} onClosed={vi.fn()} />);
    expect(await screen.findByRole("button", { name: /attach & close job/i })).toBeInTheDocument();
    expect(screen.getAllByText("Already attached to this job.")).toHaveLength(2);
  });
});
