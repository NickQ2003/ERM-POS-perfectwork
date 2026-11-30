"""Immutable, explicit BOM definitions and components only.

Revision ID: 0008_immutable_bom
Revises: 0007_workflow_templates
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0008_immutable_bom"
down_revision: str | None = "0007_workflow_templates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "bom_templates",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_bom_templates"),
        sa.UniqueConstraint("variant_id", name="uq_bom_templates_variant"),
    )
    op.create_table(
        "bom_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("template_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("is_sealed", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("created_by", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("version > 0", name="ck_bom_versions_positive"),
        sa.ForeignKeyConstraint(["template_id"], ["bom_templates.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_bom_versions"),
        sa.UniqueConstraint("template_id", "version", name="uq_bom_versions_number"),
    )
    op.create_table(
        "bom_components",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("version_id", sa.Uuid(), nullable=False),
        sa.Column("variant_id", sa.Uuid(), nullable=False),
        sa.Column("quantity", sa.Numeric(18, 6), nullable=False),
        sa.Column("unit", sa.String(30), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_bom_components_positive_quantity"),
        sa.ForeignKeyConstraint(["version_id"], ["bom_versions.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["variant_id"], ["catalog_variants.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_bom_components"),
    )
    op.create_index("ix_bom_versions_template", "bom_versions", ["template_id", "version"])
    op.create_index("ix_bom_components_version", "bom_components", ["version_id"])
    op.execute("""
        CREATE FUNCTION guard_bom_version() RETURNS trigger AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'BOM versions are immutable'; END IF;
            IF OLD.is_sealed OR NOT NEW.is_sealed OR
               (to_jsonb(NEW) - 'is_sealed') <> (to_jsonb(OLD) - 'is_sealed') THEN
                RAISE EXCEPTION 'BOM versions are immutable';
            END IF;
            RETURN NEW;
        END; $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER trg_bom_versions_immutable BEFORE UPDATE OR DELETE ON bom_versions
        FOR EACH ROW EXECUTE FUNCTION guard_bom_version()
    """)
    op.execute("""
        CREATE FUNCTION reject_bom_template_mutation() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'BOM templates are immutable'; END; $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER trg_bom_templates_immutable BEFORE UPDATE OR DELETE ON bom_templates
        FOR EACH ROW EXECUTE FUNCTION reject_bom_template_mutation()
    """)
    op.execute("""
        CREATE FUNCTION guard_bom_component() RETURNS trigger AS $$
        DECLARE parent_id uuid;
        BEGIN
            parent_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.version_id ELSE NEW.version_id END;
            IF EXISTS (
                SELECT 1 FROM bom_versions WHERE id = parent_id AND is_sealed
            ) OR TG_OP <> 'INSERT' THEN
                RAISE EXCEPTION 'sealed BOM components are immutable';
            END IF;
            RETURN NEW;
        END; $$ LANGUAGE plpgsql
    """)
    op.execute("""
        CREATE TRIGGER trg_bom_components_immutable
        BEFORE INSERT OR UPDATE OR DELETE ON bom_components
        FOR EACH ROW EXECUTE FUNCTION guard_bom_component()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER trg_bom_components_immutable ON bom_components")
    op.execute("DROP FUNCTION guard_bom_component()")
    op.execute("DROP TRIGGER trg_bom_templates_immutable ON bom_templates")
    op.execute("DROP FUNCTION reject_bom_template_mutation()")
    op.execute("DROP TRIGGER trg_bom_versions_immutable ON bom_versions")
    op.execute("DROP FUNCTION guard_bom_version()")
    op.drop_index("ix_bom_components_version", table_name="bom_components")
    op.drop_index("ix_bom_versions_template", table_name="bom_versions")
    op.drop_table("bom_components")
    op.drop_table("bom_versions")
    op.drop_table("bom_templates")
