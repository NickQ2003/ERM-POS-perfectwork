"""identity, sessions and RBAC

Revision ID: 0002_identity_rbac
Revises: 0001_foundation
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_identity_rbac"
down_revision: str | None = "0001_foundation"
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
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{name}")),
    )


def upgrade() -> None:
    _base(
        "parties",
        sa.Column("party_type", sa.String(20), nullable=False),
        sa.Column("display_name", sa.String(200), nullable=False),
    )
    _base(
        "companies",
        sa.Column("party_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(200), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(
                ["party_id"], ["parties.id"], name=op.f("fk_companies_party_id_parties")
            ),
            sa.UniqueConstraint("party_id", name=op.f("uq_companies_party_id")),
        ),
    )
    _base(
        "locations",
        sa.Column("company_id", sa.Uuid()),
        sa.Column("name", sa.String(200), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(
                ["company_id"], ["companies.id"], name=op.f("fk_locations_company_id_companies")
            ),
        ),
    )
    _base(
        "users",
        sa.Column("party_id", sa.Uuid()),
        sa.Column("email", sa.String(320), nullable=False),
        sa.Column("password_hash", sa.String(512), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(
                ["party_id"], ["parties.id"], name=op.f("fk_users_party_id_parties")
            ),
            sa.UniqueConstraint("email", name="uq_users_email"),
        ),
    )
    _base(
        "roles",
        sa.Column("name", sa.String(100), nullable=False, unique=True),
        sa.Column("description", sa.String(500)),
        sa.Column("is_system", sa.Boolean(), nullable=False),
    )
    _base(
        "permissions",
        sa.Column("resource", sa.String(100), nullable=False),
        sa.Column("action", sa.String(50), nullable=False),
        constraints=(
            sa.UniqueConstraint("resource", "action", name="uq_permissions_resource_action"),
        ),
    )
    _base(
        "user_roles",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("scope_type", sa.String(20), nullable=False),
        sa.Column("scope_id", sa.String(36)),
        constraints=(
            sa.ForeignKeyConstraint(
                ["user_id"], ["users.id"], name=op.f("fk_user_roles_user_id_users")
            ),
            sa.ForeignKeyConstraint(
                ["role_id"], ["roles.id"], name=op.f("fk_user_roles_role_id_roles")
            ),
            sa.UniqueConstraint(
                "user_id", "role_id", "scope_type", "scope_id", name="uq_user_roles_scope"
            ),
        ),
    )
    _base(
        "role_permissions",
        sa.Column("role_id", sa.Uuid(), nullable=False),
        sa.Column("permission_id", sa.Uuid(), nullable=False),
        sa.Column("scope_type", sa.String(20), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(
                ["role_id"], ["roles.id"], name=op.f("fk_role_permissions_role_id_roles")
            ),
            sa.ForeignKeyConstraint(
                ["permission_id"],
                ["permissions.id"],
                name=op.f("fk_role_permissions_permission_id_permissions"),
            ),
            sa.UniqueConstraint(
                "role_id", "permission_id", "scope_type", name="uq_role_permissions_scope"
            ),
        ),
    )
    _base(
        "permission_overrides",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("permission_id", sa.Uuid(), nullable=False),
        sa.Column("granted", sa.Boolean(), nullable=False),
        sa.Column("scope_type", sa.String(20), nullable=False),
        sa.Column("scope_id", sa.String(36)),
        sa.Column("changed_by", sa.Uuid(), nullable=False),
        constraints=(
            sa.ForeignKeyConstraint(
                ["user_id"], ["users.id"], name=op.f("fk_permission_overrides_user_id_users")
            ),
            sa.ForeignKeyConstraint(
                ["permission_id"],
                ["permissions.id"],
                name=op.f("fk_permission_overrides_permission_id_permissions"),
            ),
            sa.ForeignKeyConstraint(
                ["changed_by"], ["users.id"], name=op.f("fk_permission_overrides_changed_by_users")
            ),
        ),
    )
    _base(
        "auth_sessions",
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        constraints=(
            sa.ForeignKeyConstraint(
                ["user_id"], ["users.id"], name=op.f("fk_auth_sessions_user_id_users")
            ),
        ),
    )


def downgrade() -> None:
    for table in (
        "auth_sessions",
        "permission_overrides",
        "role_permissions",
        "user_roles",
        "permissions",
        "roles",
        "users",
        "locations",
        "companies",
        "parties",
    ):
        op.drop_table(table)
