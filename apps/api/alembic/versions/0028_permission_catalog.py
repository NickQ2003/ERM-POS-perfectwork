"""Populate the administrative permission catalog on fresh and existing databases."""

from collections.abc import Sequence
from uuid import NAMESPACE_URL, uuid5

import sqlalchemy as sa
from alembic import op

revision: str = "0028_permission_catalog"
down_revision: str | None = "0027_single_global_owner"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

CAPABILITIES = {
    "catalog": ("read", "create", "update", "delete", "prices", "visibility", "images"),
    "customers": ("read", "create", "update", "delete"),
    "orders": ("read", "create", "update"),
    "inventory": ("read", "create", "reserve", "release"),
    "cash": ("read", "open", "close"),
    "bom": ("read", "manage", "simulate"),
    "workflows": ("read", "manage"),
    "configuration": ("read", "manage"),
    "pos": ("manage_sites", "assign_profiles", "configure_stock"),
    "users": ("read", "create", "update", "delete"),
    "roles": ("read", "create", "update", "delete", "manage_permissions"),
}


def upgrade() -> None:
    bind = op.get_bind()
    for resource, actions in CAPABILITIES.items():
        for action in actions:
            bind.execute(
                sa.text(
                    "INSERT INTO permissions (id, resource, action) "
                    "VALUES (:id, :resource, :action) "
                    "ON CONFLICT (resource, action) DO NOTHING"
                ),
                {
                    "id": uuid5(NAMESPACE_URL, f"urn:nexus:permission:{resource}:{action}"),
                    "resource": resource,
                    "action": action,
                },
            )


def downgrade() -> None:
    # Catalog rows may already be referenced by role grants or user overrides.
    # Keep them, as the preceding schema understands the same permission records.
    pass
