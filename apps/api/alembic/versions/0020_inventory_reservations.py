"""Transactional inventory reservations."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0020_inventory_reservations"
down_revision: str | None = "0019_order_customer"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "inventory_reservations",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column(
            "owner_party_id",
            sa.Uuid(),
            sa.ForeignKey("parties.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "variant_id",
            sa.Uuid(),
            sa.ForeignKey("catalog_variants.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "location_id",
            sa.Uuid(),
            sa.ForeignKey("locations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("quantity", sa.Numeric(18, 6), nullable=False),
        sa.Column("reference", sa.String(255), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("status", sa.String(16), server_default="active", nullable=False),
        sa.Column("idempotency_key", sa.String(255), nullable=False),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column("release_idempotency_key", sa.String(255)),
        sa.Column(
            "created_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column("released_by", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("released_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("idempotency_key", name="uq_inventory_reservation_idempotency_key"),
        sa.UniqueConstraint(
            "owner_party_id", "reference", name="uq_inventory_reservation_owner_reference"
        ),
        sa.UniqueConstraint(
            "release_idempotency_key", name="uq_inventory_reservation_release_idempotency_key"
        ),
        sa.CheckConstraint("quantity > 0", name="ck_inventory_reservations_positive_quantity"),
        sa.CheckConstraint(
            "status IN ('active', 'released')", name="ck_inventory_reservations_status"
        ),
        sa.CheckConstraint(
            "length(trim(reference)) > 0 AND length(trim(reason)) > 0",
            name="ck_inventory_reservations_text",
        ),
    )
    op.create_index(
        "ix_inventory_reservations_stock_active",
        "inventory_reservations",
        ["owner_party_id", "variant_id", "location_id"],
        postgresql_where=sa.text("status = 'active'"),
    )
    op.create_table(
        "inventory_reservation_operations",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column("scope", sa.String(16), nullable=False),
        sa.Column("idempotency_key", sa.String(255), nullable=False),
        sa.Column(
            "actor_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column("request_fingerprint", sa.String(64), nullable=False),
        sa.Column(
            "reservation_id",
            sa.Uuid(),
            sa.ForeignKey("inventory_reservations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("response_body", sa.JSON(), nullable=False),
        sa.UniqueConstraint(
            "scope", "idempotency_key", name="uq_inventory_reservation_operation_scope_key"
        ),
    )
    op.create_table(
        "inventory_reservation_events",
        sa.Column("id", sa.Uuid(), primary_key=True, nullable=False),
        sa.Column(
            "reservation_id",
            sa.Uuid(),
            sa.ForeignKey("inventory_reservations.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("action", sa.String(16), nullable=False),
        sa.Column(
            "actor_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
        ),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_inventory_reservation_events_reservation_id",
        "inventory_reservation_events",
        ["reservation_id"],
    )
    op.execute("""
    CREATE FUNCTION reject_inventory_reservation_event_mutation() RETURNS trigger AS $$
    BEGIN RAISE EXCEPTION 'inventory reservation events are append-only'; END;
    $$ LANGUAGE plpgsql
    """)
    op.execute(
        "CREATE TRIGGER inventory_reservation_events_append_only BEFORE UPDATE OR DELETE ON inventory_reservation_events FOR EACH ROW EXECUTE FUNCTION reject_inventory_reservation_event_mutation()"
    )
    op.execute("""
    CREATE FUNCTION require_natural_reservation_owner() RETURNS trigger AS $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM parties WHERE id = NEW.owner_party_id AND party_type = 'natural_person') THEN
        RAISE EXCEPTION 'inventory owner must be a natural_person party';
      END IF;
      RETURN NEW;
    END; $$ LANGUAGE plpgsql
    """)
    op.execute(
        "CREATE TRIGGER inventory_reservation_natural_owner BEFORE INSERT OR UPDATE OF owner_party_id ON inventory_reservations FOR EACH ROW EXECUTE FUNCTION require_natural_reservation_owner()"
    )


def downgrade() -> None:
    op.execute("""
    DO $$ BEGIN
      IF EXISTS (SELECT 1 FROM inventory_reservations) THEN
        RAISE EXCEPTION 'Cannot downgrade 0020_inventory_reservations: inventory reservations exist; archive them before downgrade';
      END IF;
    END $$
    """)
    op.execute(
        "DROP TRIGGER IF EXISTS inventory_reservation_events_append_only ON inventory_reservation_events"
    )
    op.execute("DROP FUNCTION IF EXISTS reject_inventory_reservation_event_mutation()")
    op.drop_index(
        "ix_inventory_reservation_events_reservation_id", table_name="inventory_reservation_events"
    )
    op.drop_table("inventory_reservation_events")
    op.drop_table("inventory_reservation_operations")
    op.execute(
        "DROP TRIGGER IF EXISTS inventory_reservation_natural_owner ON inventory_reservations"
    )
    op.execute("DROP FUNCTION IF EXISTS require_natural_reservation_owner()")
    op.drop_index("ix_inventory_reservations_stock_active", table_name="inventory_reservations")
    op.drop_table("inventory_reservations")
