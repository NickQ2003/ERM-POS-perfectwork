"""Shared inventory balances and immutable ledger.

Revision ID: 0004_inventory
Revises: 0003_catalog
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_inventory"
down_revision: str | None = "0003_catalog"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _base(name: str, *columns: sa.Column[object], constraints: tuple[object, ...] = ()) -> None:
    op.create_table(
        name,
        sa.Column("id", sa.Uuid(), nullable=False),
        *columns,
        *constraints,
        sa.PrimaryKeyConstraint("id", name=f"pk_{name}"),
    )


def upgrade() -> None:
    _base(
        "inventory_balances",
        sa.Column("owner_party_id", sa.Uuid(), nullable=False),
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("quantity", sa.Numeric(18, 6), nullable=False, server_default="0"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        constraints=(
            sa.ForeignKeyConstraint(["owner_party_id"], ["parties.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["location_id"], ["locations.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint(
                "owner_party_id", "variant_id", "location_id", name="uq_inventory_balance_stock_key"
            ),
            sa.CheckConstraint("quantity >= 0", name="ck_inventory_balances_nonnegative"),
        ),
    )
    _base(
        "inventory_movements",
        sa.Column("owner_party_id", sa.Uuid(), nullable=False),
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("location_id", sa.Uuid(), nullable=False),
        sa.Column("movement_type", sa.String(20), nullable=False),
        sa.Column("quantity", sa.Numeric(18, 6), nullable=False),
        sa.Column("balance_after", sa.Numeric(18, 6), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("idempotency_key", sa.String(255), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        constraints=(
            sa.ForeignKeyConstraint(["owner_party_id"], ["parties.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["location_id"], ["locations.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint("idempotency_key", name="uq_inventory_movement_idempotency_key"),
            sa.CheckConstraint(
                "movement_type IN ('receipt', 'issue', 'adjustment')",
                name="ck_inventory_movements_type",
            ),
            sa.CheckConstraint(
                "quantity <> 0 AND balance_after >= 0",
                name="ck_inventory_movements_quantity_balance",
            ),
            sa.CheckConstraint("length(trim(reason)) > 0", name="ck_inventory_movements_reason"),
        ),
    )
    op.create_index(
        "ix_inventory_movements_stock_created",
        "inventory_movements",
        ["owner_party_id", "variant_id", "location_id", "created_at"],
    )
    op.execute("""
    CREATE FUNCTION reject_inventory_movement_mutation() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'inventory movements are append-only'; END;
    $$ LANGUAGE plpgsql
    """)
    op.execute("""
    CREATE TRIGGER inventory_movements_append_only
    BEFORE UPDATE OR DELETE ON inventory_movements
    FOR EACH ROW EXECUTE FUNCTION reject_inventory_movement_mutation()
    """)
    op.execute("""
    CREATE FUNCTION require_natural_inventory_owner() RETURNS trigger AS $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM parties
        WHERE id = NEW.owner_party_id AND party_type = 'natural_person'
      ) THEN
        RAISE EXCEPTION 'inventory owner must be a natural_person party';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
    """)
    for table in ("inventory_balances", "inventory_movements"):
        op.execute(f"""
        CREATE TRIGGER {table}_natural_owner
        BEFORE INSERT OR UPDATE ON {table}
        FOR EACH ROW EXECUTE FUNCTION require_natural_inventory_owner()
        """)


def downgrade() -> None:
    for table in ("inventory_movements", "inventory_balances"):
        op.execute(f"DROP TRIGGER IF EXISTS {table}_natural_owner ON {table}")
    op.execute("DROP TRIGGER IF EXISTS inventory_movements_append_only ON inventory_movements")
    op.execute("DROP FUNCTION IF EXISTS reject_inventory_movement_mutation()")
    op.execute("DROP FUNCTION IF EXISTS require_natural_inventory_owner()")
    op.drop_index("ix_inventory_movements_stock_created", table_name="inventory_movements")
    op.drop_table("inventory_movements")
    op.drop_table("inventory_balances")
