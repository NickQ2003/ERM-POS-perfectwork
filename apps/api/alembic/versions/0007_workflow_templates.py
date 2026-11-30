"""Immutable workflow definitions only (no production execution tables).

Revision ID: 0007_workflow_templates
Revises: 0006_order_drafts
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007_workflow_templates"
down_revision: str | None = "0006_order_drafts"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "workflow_templates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(500), nullable=True),
        sa.Column("owner_user_id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["owner_user_id"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_workflow_templates"),
    )
    op.create_index("ix_workflow_templates_name", "workflow_templates", ["name"])
    op.create_table(
        "workflow_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("template_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("definition", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["template_id"], ["workflow_templates.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_workflow_versions"),
        sa.UniqueConstraint("template_id", "version", name="uq_workflow_versions_template_version"),
        sa.CheckConstraint("version > 0", name="ck_workflow_versions_positive_version"),
    )
    op.create_index(
        "ix_workflow_versions_template", "workflow_versions", ["template_id", "version"]
    )

    # Protect snapshots against accidental direct SQL updates/deletes as well as API edits.
    op.execute("""
        CREATE FUNCTION reject_workflow_version_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'workflow versions are immutable';
        END;
        $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER trg_workflow_versions_immutable
        BEFORE UPDATE OR DELETE ON workflow_versions
        FOR EACH ROW EXECUTE FUNCTION reject_workflow_version_mutation()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER trg_workflow_versions_immutable ON workflow_versions")
    op.execute("DROP FUNCTION reject_workflow_version_mutation()")
    op.drop_index("ix_workflow_versions_template", table_name="workflow_versions")
    op.drop_table("workflow_versions")
    op.drop_index("ix_workflow_templates_name", table_name="workflow_templates")
    op.drop_table("workflow_templates")
