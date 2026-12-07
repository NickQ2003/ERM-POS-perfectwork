"""Store ordered, versioned production configuration for catalog products."""

import sqlalchemy as sa
from alembic import op

revision = "0030_product_pipelines"
down_revision = "0029_pos_stock_sale"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "product_pipeline_versions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("catalog_products.id"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("created_by", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("product_id", "version", name="uq_product_pipeline_version"),
    )
    op.create_table(
        "product_pipeline_processes",
        sa.Column(
            "pipeline_version_id",
            sa.Uuid(),
            sa.ForeignKey("product_pipeline_versions.id"),
            primary_key=True,
        ),
        sa.Column("position", sa.Integer(), primary_key=True),
        sa.Column(
            "workflow_version_id", sa.Uuid(), sa.ForeignKey("workflow_versions.id"), nullable=False
        ),
    )


def downgrade() -> None:
    op.drop_table("product_pipeline_processes")
    op.drop_table("product_pipeline_versions")
