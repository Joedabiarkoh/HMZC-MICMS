import api from "../../../api/axios";

// backend-fastapi/app/api/routes/jobs.py, mounted at /api/jobs. See
// JobPicker.tsx for where these are called from — a technician must
// create or select an open Job for a vessel before a new certificate
// of ANY equipment type can be created (requested directly: "the job
// creation number should be for all the certificate").

export interface Job {
  id: number;
  job_no: string;
  vessel_name: string;
  imo_no: string | null;
  // Heading and scope description of this visit (older jobs may have none).
  title: string | null;
  scope: string | null;
  po_number: string | null;
  po_pending: boolean;
  customer_name: string | null;
  status: "open" | "closed";
  certificate_count: number;
  // Documents kept with the job — see JobDocuments.tsx / CloseJobDialog.tsx.
  attachment_count: number;
  has_check_sheet: boolean;
  has_service_report: boolean;
  created_by: { id: number; email: string; full_name: string | null } | null;
  created_at: string;
  closed_by: { id: number; email: string; full_name: string | null } | null;
  closed_at: string | null;
}

export interface CreateJobInput {
  vesselName: string;
  imoNo: string;
  poNumber: string;
  poPending: boolean;
  customerName: string;
  title: string;
  scope: string;
}

export async function setJobDetails(jobNo: string, title: string, scope: string): Promise<Job> {
  const response = await api.post<Job>(`/jobs/${encodeURIComponent(jobNo)}/details`, { title, scope: scope || null });
  return response.data;
}

export async function createJob(input: CreateJobInput): Promise<Job> {
  const response = await api.post<Job>("/jobs", {
    vessel_name: input.vesselName,
    imo_no: input.imoNo || null,
    title: input.title,
    scope: input.scope || null,
    po_number: input.poNumber || null,
    po_pending: input.poPending,
    customer_name: input.customerName || null,
  });
  return response.data;
}

// vesselName omitted (or "") lists every job matching status_filter
// across all vessels — see api/routes/jobs.py's list_jobs, which
// already only filters by vessel_name when one is actually given.
// Used by JobPicker.tsx (vessel-scoped) and OpenJobs.tsx (unscoped,
// company-wide) alike.
export async function listJobs(vesselName?: string, status?: "open" | "closed"): Promise<Job[]> {
  const response = await api.get<Job[]>("/jobs", { params: { vessel_name: vesselName || undefined, status_filter: status } });
  return response.data;
}

export async function reserveCertNo(jobNo: string): Promise<{ cert_no: string; job_no: string }> {
  const response = await api.post<{ cert_no: string; job_no: string }>(`/jobs/${encodeURIComponent(jobNo)}/reserve-cert-no`);
  return response.data;
}

export async function closeJob(jobNo: string): Promise<Job> {
  const response = await api.post<Job>(`/jobs/${encodeURIComponent(jobNo)}/close`);
  return response.data;
}

export async function setJobPo(jobNo: string, poNumber: string): Promise<Job> {
  const response = await api.post<Job>(`/jobs/${encodeURIComponent(jobNo)}/set-po`, { po_number: poNumber });
  return response.data;
}

// Requested directly: when a job is closed, request the check sheet used on
// board and the service report and keep them with the job for future use.
export const JOB_DOC_CHECK_SHEET = "Check sheet";
export const JOB_DOC_SERVICE_REPORT = "Service report";
export const JOB_DOC_LABELS = [JOB_DOC_CHECK_SHEET, JOB_DOC_SERVICE_REPORT, "Other"] as const;

export interface JobAttachment {
  id: number;
  job_id: number;
  label: string;
  original_filename: string;
  content_type: string | null;
  size_bytes: number;
  uploaded_by: { id: number; email: string; full_name: string | null } | null;
  created_at: string;
}

export async function listJobAttachments(jobNo: string): Promise<JobAttachment[]> {
  const response = await api.get<JobAttachment[]>(`/jobs/${encodeURIComponent(jobNo)}/attachments`);
  return response.data;
}

export async function uploadJobAttachment(jobNo: string, file: File, label: string): Promise<JobAttachment> {
  const form = new FormData();
  form.append("file", file);
  form.append("label", label);
  const response = await api.post<JobAttachment>(`/jobs/${encodeURIComponent(jobNo)}/attachments`, form);
  return response.data;
}

export async function deleteJobAttachment(jobNo: string, id: number): Promise<void> {
  await api.delete(`/jobs/${encodeURIComponent(jobNo)}/attachments/${id}`);
}

export async function downloadJobAttachment(jobNo: string, att: JobAttachment): Promise<void> {
  const response = await api.get(`/jobs/${encodeURIComponent(jobNo)}/attachments/${att.id}/download`, { responseType: "blob" });
  const url = URL.createObjectURL(response.data);
  const link = document.createElement("a");
  link.href = url;
  link.download = att.original_filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
