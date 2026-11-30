"""Allow repeated audited operations on the same resource."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0016_repeatable_operation_audit"
down_revision: str | None = "0015_inventory_movement_sign"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint(
        "uq_operation_audit_event_resource", "operation_audit_events", type_="unique"
    )


def downgrade() -> None:
    bind = op.get_bind()
    duplicates = bind.execute(
        sa.text(
            "SELECT action, resource_type, resource_id, count(*) AS event_count "
            "FROM operation_audit_events "
            "GROUP BY action, resource_type, resource_id "
            "HAVING count(*) > 1 "
            "ORDER BY action, resource_type, resource_id "
            "LIMIT 1"
        )
    ).first()
    if duplicates is not None:
        action, resource_type, resource_id, event_count = duplicates
        raise RuntimeError(
            "Cannot downgrade 0016_repeatable_operation_audit: duplicate operation audit "
            f"events exist for action={action!r}, resource_type={resource_type!r}, "
            f"resource_id={resource_id!r} ({event_count} events). Audit events were not changed."
        )

    op.create_unique_constraint(
        "uq_operation_audit_event_resource",
        "operation_audit_events",
        ["action", "resource_type", "resource_id"],
    )
