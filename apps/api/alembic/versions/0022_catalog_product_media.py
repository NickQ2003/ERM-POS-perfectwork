"""Store bounded private catalog product image bytes."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0022_catalog_product_media"
down_revision: str | None = "0021_stock_order_confirmation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "catalog_product_media",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("content_type", sa.String(length=20), nullable=False),
        sa.Column("data", sa.LargeBinary(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("octet_length(data) <= 5242880", name="ck_catalog_product_media_size"),
        sa.CheckConstraint(
            "content_type IN ('image/jpeg', 'image/png')",
            name="ck_catalog_product_media_content_type",
        ),
        sa.ForeignKeyConstraint(["product_id"], ["catalog_products.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_catalog_product_media_product_created",
        "catalog_product_media",
        ["product_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_catalog_product_media_product_created", table_name="catalog_product_media")
    op.drop_table("catalog_product_media")
