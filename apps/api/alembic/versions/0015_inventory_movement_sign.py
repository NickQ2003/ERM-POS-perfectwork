"""Enforce inventory movement quantity signs in the database."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0015_inventory_movement_sign"
down_revision: str | None = "0014_operations_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("""
        DO $$
        DECLARE invalid_count bigint;
        BEGIN
          SELECT count(*) INTO invalid_count
          FROM inventory_movements
          WHERE NOT (
            (movement_type = 'receipt' AND quantity > 0)
            OR (movement_type = 'issue' AND quantity < 0)
            OR (movement_type = 'adjustment' AND quantity <> 0)
          );
          IF invalid_count > 0 THEN
            RAISE EXCEPTION
              'Cannot apply inventory movement sign constraint: % invalid historical row(s). '
              'No data was changed; review and correct these rows before retrying.',
              invalid_count;
          END IF;
        END $$
    """)
    op.create_check_constraint(
        "ck_inventory_movements_type_quantity_sign",
        "inventory_movements",
        "(movement_type = 'receipt' AND quantity > 0) "
        "OR (movement_type = 'issue' AND quantity < 0) "
        "OR (movement_type = 'adjustment' AND quantity <> 0)",
    )


def downgrade() -> None:
    op.drop_constraint(
        "ck_inventory_movements_type_quantity_sign",
        "inventory_movements",
        type_="check",
    )
