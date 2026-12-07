"""Enforce a single global business owner.

Revision ID: 0027_single_global_owner
Revises: 0026_pos_order_site
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0027_single_global_owner"
down_revision: str | None = "0026_pos_order_site"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(sa.text("LOCK TABLE user_roles IN SHARE ROW EXCLUSIVE MODE"))
    duplicate_owners = bind.execute(
        sa.text(
            "SELECT r.name, count(DISTINCT ur.user_id) AS owners FROM user_roles ur "
            "JOIN roles r ON r.id = ur.role_id "
            "WHERE r.name IN ('owner', 'owner_dev') "
            "AND ur.scope_type = 'global' AND ur.scope_id IS NULL GROUP BY r.name "
            "HAVING count(DISTINCT ur.user_id) > 1"
        )
    ).all()
    if duplicate_owners:
        raise RuntimeError(
            "Cannot enforce single owner identities: multiple users currently hold a global "
            "owner/owner_dev role. Resolve legacy assignments explicitly and retry; no "
            "assignments were changed."
        )
    if bind.execute(
        sa.text("SELECT 1 FROM roles WHERE name = 'owner_dev' AND NOT is_system")
    ).scalar_one_or_none():
        raise RuntimeError(
            "Cannot reserve owner_dev: a custom role already uses this name. "
            "Resolve the name collision explicitly and retry."
        )
    op.execute(
        """
        CREATE FUNCTION enforce_single_global_owner() RETURNS trigger AS $$
        DECLARE identity_role text;
        BEGIN
          SELECT name INTO identity_role FROM roles WHERE id = NEW.role_id;
          IF identity_role IN ('owner', 'owner_dev')
             AND NEW.scope_type = 'global' AND NEW.scope_id IS NULL THEN
            -- Serialize writes using a row version so repeatable-read transactions
            -- cannot both pass the uniqueness check on their original snapshots.
            UPDATE roles SET is_system = is_system WHERE id = NEW.role_id;
            IF EXISTS (
               SELECT 1 FROM user_roles ur
               JOIN roles r ON r.id = ur.role_id
               WHERE r.name = identity_role
                 AND ur.scope_type = 'global' AND ur.scope_id IS NULL
                 AND ur.user_id <> NEW.user_id
            ) THEN
              RAISE EXCEPTION 'only one global owner identity is permitted'
                USING ERRCODE = 'unique_violation';
            END IF;
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql
        """
    )
    op.execute(
        "CREATE TRIGGER single_global_owner BEFORE INSERT OR UPDATE OF role_id, scope_type, "
        "scope_id, user_id ON user_roles FOR EACH ROW "
        "EXECUTE FUNCTION enforce_single_global_owner()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS single_global_owner ON user_roles")
    op.execute("DROP FUNCTION IF EXISTS enforce_single_global_owner()")
