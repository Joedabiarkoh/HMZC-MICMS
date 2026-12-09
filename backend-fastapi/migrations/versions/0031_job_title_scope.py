"""Job heading and scope

Revision ID: 0031_job_title_scope
Revises: 0030_job_attachments
Create Date: 2026-12-09

Requested directly: each job opened gets a heading and a description of its scope,
so when a vessel is selected every job under it can be told apart (the same vessel
is visited on different dates for different scopes).
"""
from alembic import op
import sqlalchemy as sa

revision = "0031_job_title_scope"
down_revision = "0030_job_attachments"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("jobs", sa.Column("title", sa.String(), nullable=True))
    op.add_column("jobs", sa.Column("scope", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("jobs", "scope")
    op.drop_column("jobs", "title")
