"""Declared cash-session opening and closing only.

Revision ID: 0009_cash_sessions
Revises: 0008_immutable_bom
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0009_cash_sessions"
down_revision: str | None = "0008_immutable_bom"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "cash_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(10), server_default="open", nullable=False),
        sa.Column("opening_amount", sa.Numeric(18, 2), nullable=False),
        sa.Column(
            "opened_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("opened_by", sa.Uuid(), nullable=False),
        sa.Column("closing_amount", sa.Numeric(18, 2), nullable=True),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed_by", sa.Uuid(), nullable=True),
        sa.CheckConstraint("status IN ('open', 'closed')", name="ck_cash_sessions_status"),
        sa.CheckConstraint(
            "(status = 'open' AND closing_amount IS NULL AND closed_at IS NULL "
            "AND closed_by IS NULL) "
            "OR (status = 'closed' AND closing_amount IS NOT NULL AND closed_at IS NOT NULL "
            "AND closed_by IS NOT NULL)",
            name="ck_cash_sessions_close_fields",
        ),
        sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["opened_by"], ["users.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["closed_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_cash_sessions"),
    )
    op.create_index(
        "uq_cash_sessions_one_open_per_company",
        "cash_sessions",
        ["company_id"],
        unique=True,
        postgresql_where=sa.text("status = 'open'"),
    )
    op.create_index("ix_cash_sessions_company_opened", "cash_sessions", ["company_id", "opened_at"])


def downgrade() -> None:
    op.drop_index("ix_cash_sessions_company_opened", table_name="cash_sessions")
    op.drop_index("uq_cash_sessions_one_open_per_company", table_name="cash_sessions")
    op.drop_table("cash_sessions")
