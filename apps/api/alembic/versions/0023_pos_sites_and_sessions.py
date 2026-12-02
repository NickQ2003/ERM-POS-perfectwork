"""Explicit POS sites, per-site profiles, and isolated sessions."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0023_pos_sites_and_sessions"
down_revision: str | None = "0022_catalog_product_media"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _base(name: str, *columns: sa.Column[object], constraints: tuple[object, ...] = ()) -> None:
    op.create_table(
        name,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        *columns,
        *constraints,
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{name}")),
    )


def upgrade() -> None:
    _base(
        "pos_sites",
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        constraints=(
            sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint("company_id", "name", name="uq_pos_sites_company_name"),
        ),
    )
    _base(
        "pos_assignments",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("site_id", sa.Uuid(), nullable=False),
        sa.Column("profile", sa.String(100), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        constraints=(
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["site_id"], ["pos_sites.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint("user_id", "site_id", name="uq_pos_assignments_user_site"),
        ),
    )
    _base(
        "pos_sessions",
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("site_id", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        constraints=(
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["site_id"], ["pos_sites.id"], ondelete="RESTRICT"),
        ),
    )
    op.create_index("ix_pos_sessions_user_site", "pos_sessions", ["user_id", "site_id"])


def downgrade() -> None:
    op.drop_index("ix_pos_sessions_user_site", table_name="pos_sessions")
    op.drop_table("pos_sessions")
    op.drop_table("pos_assignments")
    op.drop_table("pos_sites")
