"""Add global catalog categories and attribute definitions.

Revision ID: 0011_catalog_cat_attrs
Revises: 0010_entity_creation_audit
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0011_catalog_cat_attrs"
down_revision: str | None = "0010_entity_creation_audit"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _create_catalog_table(name: str) -> None:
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
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id", name=f"pk_{name}"),
    )
    op.create_index(f"ix_{name}_active", name, ["is_active", "deleted_at"])


def upgrade() -> None:
    _create_catalog_table("catalog_categories")
    _create_catalog_table("catalog_attributes")


def downgrade() -> None:
    op.drop_index("ix_catalog_attributes_active", table_name="catalog_attributes")
    op.drop_index("ix_catalog_categories_active", table_name="catalog_categories")
    op.drop_table("catalog_attributes")
    op.drop_table("catalog_categories")
