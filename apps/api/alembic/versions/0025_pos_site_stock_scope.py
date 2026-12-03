"""Explicit stock identity for each POS site."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0025_pos_site_stock_scope"
# Provisional until the parallel POS cash revision 0024 is finalized.
down_revision: str | None = "0024_pos_cash_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "pos_site_stock_scopes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("site_id", sa.Uuid(), nullable=False),
        sa.Column("owner_party_id", sa.Uuid(), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["site_id"], ["pos_sites.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["owner_party_id"], ["parties.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["location_id"], ["locations.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_pos_site_stock_scopes")),
        sa.UniqueConstraint("site_id", name="uq_pos_site_stock_scopes_site"),
    )


def downgrade() -> None:
    op.drop_table("pos_site_stock_scopes")
