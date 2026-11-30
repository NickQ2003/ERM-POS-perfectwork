"""Initial catalog, variants and company/channel prices.

Revision ID: 0003_catalog
Revises: 0002_identity_rbac
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_catalog"
down_revision: str | None = "0002_identity_rbac"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _base(name: str, *columns: sa.Column[object], constraints: tuple[object, ...] = ()) -> None:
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
        *columns,
        *constraints,
        sa.PrimaryKeyConstraint("id", name=f"pk_{name}"),
    )


def upgrade() -> None:
    _base(
        "catalog_products",
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("product_type", sa.String(20), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        constraints=(
            sa.CheckConstraint(
                "product_type IN ('physical', 'raw_material', 'sellable')",
                name="ck_catalog_products_product_type",
            ),
        ),
    )
    _base(
        "catalog_variants",
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("sku", sa.String(100), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        constraints=(
            sa.ForeignKeyConstraint(["product_id"], ["catalog_products.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint("sku", name="uq_catalog_variants_sku"),
        ),
    )
    _base(
        "channel_products",
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("channel", sa.String(30), nullable=False),
        sa.Column("is_published", sa.Boolean(), nullable=False, server_default=sa.false()),
        constraints=(
            sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="RESTRICT"),
            sa.UniqueConstraint(
                "variant_id",
                "company_id",
                "channel",
                name="uq_channel_products_variant_company_channel",
            ),
            sa.CheckConstraint(
                "channel IN ('pos', 'perfectwork_web', 'supercupos_web')",
                name="ck_channel_products_channel",
            ),
        ),
    )
    _base(
        "channel_prices",
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("company_id", sa.Uuid(), nullable=False),
        sa.Column("channel", sa.String(30), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="COP"),
        sa.Column(
            "valid_from",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("valid_to", sa.DateTime(timezone=True)),
        sa.Column("changed_by", sa.Uuid(), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["company_id"], ["companies.id"], ondelete="RESTRICT"),
            sa.ForeignKeyConstraint(["changed_by"], ["users.id"], ondelete="RESTRICT"),
            sa.CheckConstraint(
                "channel IN ('pos', 'perfectwork_web', 'supercupos_web')",
                name="ck_channel_prices_channel",
            ),
            sa.CheckConstraint("amount >= 0", name="ck_channel_prices_nonnegative"),
            sa.CheckConstraint(
                "valid_to IS NULL OR valid_to > valid_from", name="ck_channel_prices_validity"
            ),
        ),
    )
    op.create_index("ix_catalog_products_active", "catalog_products", ["is_active", "deleted_at"])
    op.create_index("ix_catalog_variants_product", "catalog_variants", ["product_id"])
    op.create_index(
        "ix_channel_prices_lookup",
        "channel_prices",
        ["variant_id", "company_id", "channel", "valid_from"],
    )
    permissions = sa.table(
        "permissions",
        sa.column("id", sa.Uuid()),
        sa.column("resource", sa.String()),
        sa.column("action", sa.String()),
    )
    from uuid import uuid4

    op.bulk_insert(
        permissions,
        [
            {"id": uuid4(), "resource": "catalog", "action": action}
            for action in ("read", "create", "update", "delete")
        ],
    )


def downgrade() -> None:
    op.execute(
        "DELETE FROM permission_overrides USING permissions "
        "WHERE permission_overrides.permission_id = permissions.id "
        "AND permissions.resource = 'catalog'"
    )
    op.execute(
        "DELETE FROM role_permissions USING permissions "
        "WHERE role_permissions.permission_id = permissions.id "
        "AND permissions.resource = 'catalog'"
    )
    op.execute(
        "DELETE FROM permissions WHERE resource = 'catalog' "
        "AND action IN ('read', 'create', 'update', 'delete')"
    )
    op.drop_index("ix_channel_prices_lookup", table_name="channel_prices")
    op.drop_index("ix_catalog_variants_product", table_name="catalog_variants")
    op.drop_index("ix_catalog_products_active", table_name="catalog_products")
    op.drop_table("channel_prices")
    op.drop_table("channel_products")
    op.drop_table("catalog_variants")
    op.drop_table("catalog_products")
