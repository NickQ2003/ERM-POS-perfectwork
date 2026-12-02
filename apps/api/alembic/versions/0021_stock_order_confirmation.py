"""Experimental stock-only order confirmation snapshots."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0021_stock_order_confirmation"
down_revision: str | None = "0020_inventory_reservations"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("ck_orders_draft_only", "orders", type_="check")
    op.create_check_constraint(
        "ck_orders_confirmation_status", "orders", "status IN ('draft', 'confirmed')"
    )
    op.add_column("orders", sa.Column("confirmed_at", sa.DateTime(timezone=True)))
    op.add_column(
        "order_items",
        sa.Column("unit_price_snapshot", sa.Numeric(12, 2)),
    )
    op.add_column("order_items", sa.Column("total_snapshot", sa.Numeric(18, 2)))
    op.create_check_constraint(
        "ck_order_items_price_snapshots",
        "order_items",
        "(unit_price_snapshot IS NULL AND total_snapshot IS NULL) OR "
        "(unit_price_snapshot IS NOT NULL AND total_snapshot IS NOT NULL AND "
        "unit_price_snapshot >= 0 AND total_snapshot >= 0)",
    )


def downgrade() -> None:
    op.execute("""
    DO $$ BEGIN
      IF EXISTS (
        SELECT 1 FROM orders WHERE status = 'confirmed' OR confirmed_at IS NOT NULL
      ) OR EXISTS (
        SELECT 1 FROM order_items
        WHERE unit_price_snapshot IS NOT NULL OR total_snapshot IS NOT NULL
      ) THEN
        RAISE EXCEPTION 'Cannot downgrade 0021: confirmed orders or price snapshots exist';
      END IF;
    END $$
    """)
    op.drop_constraint("ck_order_items_price_snapshots", "order_items", type_="check")
    op.drop_column("order_items", "total_snapshot")
    op.drop_column("order_items", "unit_price_snapshot")
    op.drop_column("orders", "confirmed_at")
    op.drop_constraint("ck_orders_confirmation_status", "orders", type_="check")
    op.create_check_constraint("ck_orders_draft_only", "orders", "status = 'draft'")
