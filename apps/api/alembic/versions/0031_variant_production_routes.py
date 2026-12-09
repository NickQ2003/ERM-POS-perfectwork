"""Allow independent production routes for variants and optional processes and steps."""

import sqlalchemy as sa
from alembic import op

revision = "0031_variant_production_routes"
down_revision = "0030_product_pipelines"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "product_pipeline_versions",
        sa.Column("variant_id", sa.Uuid(), sa.ForeignKey("catalog_variants.id")),
    )
    op.create_index(
        "uq_product_pipeline_base_version",
        "product_pipeline_versions",
        ["product_id", "version"],
        unique=True,
        postgresql_where=sa.text("variant_id IS NULL"),
    )
    op.create_index(
        "uq_product_pipeline_variant_version",
        "product_pipeline_versions",
        ["variant_id", "version"],
        unique=True,
        postgresql_where=sa.text("variant_id IS NOT NULL"),
    )
    op.drop_constraint("uq_product_pipeline_version", "product_pipeline_versions", type_="unique")
    op.add_column(
        "product_pipeline_processes",
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column(
        "product_pipeline_processes",
        sa.Column("step_overrides", sa.JSON(), nullable=False, server_default=sa.text("'{}'")),
    )


def downgrade() -> None:
    # Older revisions cannot represent these routes without losing configuration.
    if op.get_bind().scalar(
        sa.text(
            "SELECT EXISTS (SELECT 1 FROM product_pipeline_versions WHERE variant_id IS NOT NULL)"
            " OR EXISTS (SELECT 1 FROM product_pipeline_processes"
            " WHERE NOT enabled OR CAST(step_overrides AS text) <> '{}')"
        )
    ):
        raise RuntimeError("Cannot downgrade while customized production routes exist")
    op.drop_column("product_pipeline_processes", "step_overrides")
    op.drop_column("product_pipeline_processes", "enabled")
    op.create_unique_constraint(
        "uq_product_pipeline_version", "product_pipeline_versions", ["product_id", "version"]
    )
    op.drop_index("uq_product_pipeline_variant_version", "product_pipeline_versions")
    op.drop_index("uq_product_pipeline_base_version", "product_pipeline_versions")
    op.drop_column("product_pipeline_versions", "variant_id")
