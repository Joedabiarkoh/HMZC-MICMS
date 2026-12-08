from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import relationship

from app.models.base import BaseModel

# Requested directly: when a job is closed, ask for the check sheet used on
# board and the service report, and keep them with that job for future use so
# they can be viewed alongside the job's scope. Same storage as invoice/PO
# attachments (core/file_storage.py, ATTACHMENTS_DIR), so they are covered by
# the nightly backup too.
JOB_DOC_CHECK_SHEET = "Check sheet"
JOB_DOC_SERVICE_REPORT = "Service report"
JOB_DOC_OTHER = "Other"
JOB_DOC_LABELS = (JOB_DOC_CHECK_SHEET, JOB_DOC_SERVICE_REPORT, JOB_DOC_OTHER)


class JobAttachment(BaseModel):
    __tablename__ = "job_attachments"

    id = Column(Integer, primary_key=True, index=True)
    job_id = Column(Integer, ForeignKey("jobs.id"), nullable=False, index=True)
    label = Column(String, nullable=False, default=JOB_DOC_OTHER)
    original_filename = Column(String, nullable=False)
    stored_filename = Column(String, nullable=False)
    content_type = Column(String, nullable=True)
    size_bytes = Column(Integer, nullable=False)

    uploaded_by_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    uploaded_by = relationship("User")

    created_at = Column(DateTime(timezone=True), server_default=func.now())
