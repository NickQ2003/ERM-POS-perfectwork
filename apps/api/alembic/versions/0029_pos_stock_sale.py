"""Persist stock-order settlement and delivery in the isolated POS flow."""

import sqlalchemy as sa
from alembic import op

revision = "0029_pos_stock_sale"
down_revision = "0028_permission_catalog"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("orders", sa.Column("delivered_at", sa.DateTime(timezone=True)))
    op.add_column("order_items", sa.Column("stock_reservation_id", sa.Uuid()))
    op.create_foreign_key(
        "fk_order_items_stock_reservation_id_inventory_reservations",
        "order_items",
        "inventory_reservations",
        ["stock_reservation_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_unique_constraint(
        "uq_order_items_stock_reservation_id", "order_items", ["stock_reservation_id"]
    )
    op.drop_constraint("ck_inventory_reservations_status", "inventory_reservations", type_="check")
    op.create_check_constraint(
        "ck_inventory_reservations_status",
        "inventory_reservations",
        "status IN ('active', 'released', 'consumed')",
    )
    op.create_table(
        "order_payments",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("order_id", sa.Uuid(), sa.ForeignKey("orders.id"), nullable=False),
        sa.Column(
            "cash_session_id", sa.Uuid(), sa.ForeignKey("pos_cash_sessions.id"), nullable=False
        ),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("amount", sa.Numeric(18, 2), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("amount > 0", name=op.f("ck_order_payments_positive_amount")),
    )
    op.create_index("ix_order_payments_order_id", "order_payments", ["order_id"])
    op.create_index("ix_order_payments_cash_session_id", "order_payments", ["cash_session_id"])


def downgrade() -> None:
    if (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT EXISTS (SELECT 1 FROM order_payments) "
                "OR EXISTS (SELECT 1 FROM orders WHERE delivered_at IS NOT NULL)"
            )
        )
        .scalar_one()
    ):
        raise RuntimeError("Cannot downgrade 0029 while POS payments or deliveries exist")
    op.drop_table("order_payments")
    op.drop_column("order_items", "stock_reservation_id")
    op.drop_column("orders", "delivered_at")
    op.execute("UPDATE inventory_reservations SET status = 'released' WHERE status = 'consumed'")
    op.drop_constraint("ck_inventory_reservations_status", "inventory_reservations", type_="check")
    op.create_check_constraint(
        "ck_inventory_reservations_status",
        "inventory_reservations",
        "status IN ('active', 'released')",
    )
