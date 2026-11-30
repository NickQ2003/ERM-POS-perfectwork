"""Add explicit many-to-many product/category associations.

Revision ID: 0012_catalog_product_categories
Revises: 0011_catalog_cat_attrs
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0012_catalog_product_categories"
down_revision: str | None = "0011_catalog_cat_attrs"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "catalog_product_categories",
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
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(["product_id"], ["catalog_products.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["category_id"], ["catalog_categories.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_catalog_product_categories"),
        sa.UniqueConstraint("product_id", "category_id", name="uq_catalog_product_categories_pair"),
    )
    op.create_index(
        "ix_catalog_product_categories_product_id", "catalog_product_categories", ["product_id"]
    )
    op.create_index(
        "ix_catalog_product_categories_category_id", "catalog_product_categories", ["category_id"]
    )


def downgrade() -> None:
    op.drop_index(
        "ix_catalog_product_categories_category_id", table_name="catalog_product_categories"
    )
    op.drop_index(
        "ix_catalog_product_categories_product_id", table_name="catalog_product_categories"
    )
    op.drop_table("catalog_product_categories")
