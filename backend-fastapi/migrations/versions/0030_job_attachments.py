"""Job attachments (check sheet, service report)

Revision ID: 0030_job_attachments
Revises: 0029_kwanza_bank
Create Date: 2026-12-08

Requested directly: when a job is closed, ask for the check sheet used on
board and the service report, and keep them with the job for future use.
"""
from alembic import op
import sqlalchemy as sa

revision = "0030_job_attachments"
down_revision = "0029_kwanza_bank"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "job_attachments",
        sa.Column("id", sa.Integer(), primary_key=True, index=True),
        sa.Column("job_id", sa.Integer(), sa.ForeignKey("jobs.id"), nullable=False, index=True),
        sa.Column("label", sa.String(), nullable=False, server_default="Other"),
        sa.Column("original_filename", sa.String(), nullable=False),
        sa.Column("stored_filename", sa.String(), nullable=False),
        sa.Column("content_type", sa.String(), nullable=True),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("uploaded_by_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
    )


def downgrade() -> None:
    op.drop_table("job_attachments")
