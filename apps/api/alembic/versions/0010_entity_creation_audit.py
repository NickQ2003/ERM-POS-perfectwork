"""audit initial entity registration

Revision ID: 0010_entity_creation_audit
Revises: 0009_cash_sessions
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010_entity_creation_audit"
down_revision: str | None = "0009_cash_sessions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "entity_creation_audit",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("entity_type", sa.String(30), nullable=False),
        sa.Column("entity_id", sa.String(36), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=False),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name=op.f("fk_entity_creation_audit_actor_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_entity_creation_audit")),
    )
    op.create_index(
        "ix_entity_creation_audit_entity",
        "entity_creation_audit",
        ["entity_type", "entity_id"],
    )
    op.create_index(
        "ix_entity_creation_audit_actor",
        "entity_creation_audit",
        ["actor_id", "occurred_at"],
    )
    op.execute(
        """
        CREATE FUNCTION reject_entity_audit_mutation() RETURNS trigger AS $$
        BEGIN RAISE EXCEPTION 'entity creation audit is append-only'; END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        """
        CREATE TRIGGER entity_creation_audit_append_only
        BEFORE UPDATE OR DELETE ON entity_creation_audit
        FOR EACH ROW EXECUTE FUNCTION reject_entity_audit_mutation()
        """
    )
    op.create_index(
        "uq_companies_name_ci",
        "companies",
        [sa.text("lower(name)")],
        unique=True,
    )
    op.create_index(
        "uq_locations_scope_name_ci",
        "locations",
        [
            sa.text("coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid)"),
            sa.text("lower(name)"),
        ],
        unique=True,
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER entity_creation_audit_append_only ON entity_creation_audit")
    op.execute("DROP FUNCTION reject_entity_audit_mutation()")
    op.drop_index("uq_locations_scope_name_ci", table_name="locations")
    op.drop_index("uq_companies_name_ci", table_name="companies")
    op.drop_index("ix_entity_creation_audit_actor", table_name="entity_creation_audit")
    op.drop_index("ix_entity_creation_audit_entity", table_name="entity_creation_audit")
    op.drop_table("entity_creation_audit")
