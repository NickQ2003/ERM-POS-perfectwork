"""Shared PostgreSQL login rate-limit counters.

Revision ID: 0005_login_rate_limits
Revises: 0004_inventory
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_login_rate_limits"
down_revision: str | None = "0004_inventory"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "login_rate_limits",
        sa.Column("scope", sa.String(8), nullable=False),
        sa.Column("key_hash", sa.String(64), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("scope", "key_hash", name="pk_login_rate_limits"),
        sa.CheckConstraint("scope IN ('account', 'ip')", name="ck_login_rate_limits_scope"),
        sa.CheckConstraint("attempts > 0", name="ck_login_rate_limits_attempts"),
    )
    op.create_index("ix_login_rate_limits_expiry", "login_rate_limits", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_login_rate_limits_expiry", table_name="login_rate_limits")
    op.drop_table("login_rate_limits")
