"""Create the global customer directory and PII-free audit."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0017_customers"
down_revision: str | None = "0016_repeatable_operation_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "customers",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_customers")),
    )
    op.create_index("ix_customers_name", "customers", ["name"])
    op.create_index("ix_customers_deleted_at", "customers", ["deleted_at"])
    op.create_table(
        "customer_audit_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column("customer_id", sa.Uuid(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name=op.f("fk_customer_audit_events_actor_id_users")),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_customer_audit_events")),
    )
    op.create_index("ix_customer_audit_events_customer_id", "customer_audit_events", ["customer_id"])


def downgrade() -> None:
    op.drop_index("ix_customer_audit_events_customer_id", table_name="customer_audit_events")
    op.drop_table("customer_audit_events")
    op.drop_index("ix_customers_deleted_at", table_name="customers")
    op.drop_index("ix_customers_name", table_name="customers")
    op.drop_table("customers")
