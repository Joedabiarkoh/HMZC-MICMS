from datetime import datetime
from typing import Optional

from pydantic import BaseModel

from app.schemas.user import UserResponse


class JobCreate(BaseModel):
    vessel_name: str
    imo_no: Optional[str] = None
    # Heading and scope description; the heading is required when opening a job.
    title: Optional[str] = None
    scope: Optional[str] = None
    po_number: Optional[str] = None
    # Requested directly: "include PO required, if PO not available
    # include a section for PO not available now" — set true when the
    # client hasn't issued a PO yet; validated in create_job (see
    # api/routes/jobs.py) as requiring customer_name in that case,
    # since a job always needs SOME way to identify who it's for.
    po_pending: bool = False
    customer_name: Optional[str] = None


# Requested directly: "if PO not available allow to enter customer
# name" then "PO becomes editable on the open Job" once it's finally
# issued — a technician/admin can come back and fill it in without
# starting a new job.
class JobSetPo(BaseModel):
    po_number: str


class JobSetDetails(BaseModel):
    title: str
    scope: Optional[str] = None


class JobResponse(BaseModel):
    id: int
    job_no: str
    vessel_name: str
    imo_no: Optional[str] = None
    title: Optional[str] = None
    scope: Optional[str] = None
    po_number: Optional[str] = None
    po_pending: bool
    customer_name: Optional[str] = None
    status: str
    # Requested directly: "so that all certificate issued will stay
    # under that job number and easy to track" — the real count of
    # certificates tagged with this job_no, across every equipment
    # type. Computed and attached in api/routes/jobs.py, not a real
    # column here.
    certificate_count: int = 0
    # Documents kept with the job (see models/job_attachment.py): the check
    # sheet used on board and the service report are the two a closed job is
    # expected to carry. Computed in api/routes/jobs.py, not real columns.
    attachment_count: int = 0
    has_check_sheet: bool = False
    has_service_report: bool = False
    created_by: Optional[UserResponse] = None
    created_at: datetime
    closed_by: Optional[UserResponse] = None
    closed_at: Optional[datetime] = None

    class Config:
        from_attributes = True


class JobAttachmentResponse(BaseModel):
    id: int
    job_id: int
    label: str
    original_filename: str
    content_type: Optional[str] = None
    size_bytes: int
    uploaded_by: Optional[UserResponse] = None
    created_at: datetime

    class Config:
        from_attributes = True


# Response for reserving a certificate number under a job — only
# actually called by Loose Gear (see cert_number_counter.py for how
# the number itself is generated); every other equipment type just
# tags jobRef and keeps its own existing client-side cert_no scheme.
class JobReserveResult(BaseModel):
    cert_no: str
    job_no: str
