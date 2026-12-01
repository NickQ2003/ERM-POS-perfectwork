"""Prevent duplicate user-role assignments with a NULL scope."""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0018_unique_global_user_roles"
down_revision: str | None = "0017_customers"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

INDEX_NAME = "uq_user_roles_null_scope"


def upgrade() -> None:
    duplicates = op.get_bind().execute(
        sa.text(
            "SELECT user_id, role_id, scope_type, count(*) AS duplicate_count "
            "FROM user_roles WHERE scope_id IS NULL "
            "GROUP BY user_id, role_id, scope_type HAVING count(*) > 1 "
            "ORDER BY user_id, role_id, scope_type LIMIT 10"
        )
    ).all()
    if duplicates:
        details = "; ".join(
            f"user_id={row.user_id}, role_id={row.role_id}, "
            f"scope_type={row.scope_type}, count={row.duplicate_count}"
            for row in duplicates
        )
        raise RuntimeError(
            "Cannot add unique global user-role index: duplicate user_roles rows "
            f"with NULL scope_id exist (showing up to 10): {details}. "
            "Resolve these duplicates explicitly, then retry the migration."
        )

    op.create_index(
        INDEX_NAME,
        "user_roles",
        ["user_id", "role_id", "scope_type"],
        unique=True,
        postgresql_where=sa.text("scope_id IS NULL"),
    )


def downgrade() -> None:
    op.drop_index(INDEX_NAME, table_name="user_roles")
