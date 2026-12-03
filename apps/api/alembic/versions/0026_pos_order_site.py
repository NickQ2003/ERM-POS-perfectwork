"""Associate POS draft orders with their originating site."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0026_pos_order_site"
down_revision: str | None = "0025_pos_site_stock_scope"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("site_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_orders_site_id_pos_sites",
        "orders",
        "pos_sites",
        ["site_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_index("ix_orders_site_id", "orders", ["site_id"])


def downgrade() -> None:
    op.drop_index("ix_orders_site_id", table_name="orders")
    op.drop_constraint("fk_orders_site_id_pos_sites", "orders", type_="foreignkey")
    op.drop_column("orders", "site_id")
