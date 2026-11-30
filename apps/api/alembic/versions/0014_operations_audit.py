"""Add append-only audit events for draft orders and cash sessions."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0014_operations_audit"
down_revision: str | None = "0013_cash_idempotency"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "operation_audit_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(50), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("resource_type", sa.String(50), nullable=False),
        sa.Column("resource_id", sa.Uuid(), nullable=False),
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_operation_audit_events"),
        sa.UniqueConstraint(
            "action", "resource_type", "resource_id", name="uq_operation_audit_event_resource"
        ),
    )
    op.create_index(
        "ix_operation_audit_company_time", "operation_audit_events", ["company_id", "occurred_at"]
    )
    op.execute("""
        CREATE FUNCTION reject_operation_audit_mutation() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'operation audit events are append-only'; END;
        $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER operation_audit_events_append_only
        BEFORE UPDATE OR DELETE ON operation_audit_events
        FOR EACH ROW EXECUTE FUNCTION reject_operation_audit_mutation()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER operation_audit_events_append_only ON operation_audit_events")
    op.execute("DROP FUNCTION reject_operation_audit_mutation()")
    op.drop_index("ix_operation_audit_company_time", table_name="operation_audit_events")
    op.drop_table("operation_audit_events")
