"""Alembic migration tests (require a real PostgreSQL database).

The tests are skipped when ``TEST_DATABASE_URL`` is not set. To run them locally,
use the runner that creates its own disposable database:

.. code-block:: bash

    python scripts/test_suite_docker.py
"""

from __future__ import annotations

import os
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")
ALEMBIC_INI = Path(__file__).resolve().parents[1] / "alembic.ini"


def _alembic_config(database_url: str) -> object:
    from alembic.config import Config

    config = Config(str(ALEMBIC_INI))
    config.set_main_option("sqlalchemy.url", database_url)
    return config


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
def test_upgrade_and_downgrade_are_reversible() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)

    command.downgrade(config, "base")
    command.upgrade(config, "head")

    command.downgrade(config, "base")
    command.upgrade(config, "head")


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_migration_creates_expected_tables() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    command.upgrade(config, "head")

    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.connect() as connection:
            result = await connection.execute(
                text(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema = 'public' ORDER BY table_name"
                )
            )
            tables = {row[0] for row in result.fetchall()}
            trigger = await connection.scalar(
                text(
                    "SELECT count(*) FROM pg_trigger "
                    "WHERE tgname = 'trg_workflow_versions_immutable' AND NOT tgisinternal"
                )
            )
    finally:
        await engine.dispose()

    assert "alembic_version" in tables
    assert "app_metadata" in tables
    assert "idempotency_keys" in tables
    assert {
        "catalog_products",
        "catalog_variants",
        "catalog_categories",
        "catalog_attributes",
        "catalog_product_categories",
        "channel_products",
        "channel_prices",
        "catalog_product_media",
    } <= tables
    assert {"workflow_templates", "workflow_versions"} <= tables
    assert {"bom_templates", "bom_versions", "bom_components"} <= tables
    assert "production_orders" not in tables
    assert trigger == 1


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_single_owner_migration_aborts_without_rewriting_legacy_assignments(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A legacy multi-owner database must be resolved manually before this migration."""
    from alembic import command

    base_url = make_url(TEST_DATABASE_URL)
    database = f"owner_conflict_{uuid4().hex}"
    admin_engine = create_async_engine(base_url)
    async with admin_engine.connect() as connection:
        await connection.execution_options(isolation_level="AUTOCOMMIT")
        await connection.execute(text(f'CREATE DATABASE "{database}"'))
    scoped_url = base_url.set(database=database)
    scoped_dsn = scoped_url.render_as_string(hide_password=False)
    monkeypatch.setenv("TEST_DATABASE_URL", scoped_dsn)
    config = _alembic_config(scoped_dsn)
    engine = create_async_engine(scoped_url)
    try:
        command.upgrade(config, "0026_pos_order_site")
        owner_ids = [uuid4(), uuid4()]
        role_id = uuid4()
        async with engine.begin() as connection:
            await connection.execute(
                text("INSERT INTO roles (id, name, is_system) " "VALUES (:id, 'owner', true)"),
                {"id": role_id},
            )
            for user_id in owner_ids:
                await connection.execute(
                    text(
                        "INSERT INTO users (id, email, password_hash, is_active) "
                        "VALUES (:id, :email, 'test-hash', true)"
                    ),
                    {"id": user_id, "email": f"{user_id}@example.test"},
                )
                await connection.execute(
                    text(
                        "INSERT INTO user_roles (id, user_id, role_id, scope_type) "
                        "VALUES (:id, :user_id, :role_id, 'global')"
                    ),
                    {"id": uuid4(), "user_id": user_id, "role_id": role_id},
                )

        with pytest.raises(RuntimeError, match="multiple users currently hold"):
            command.upgrade(config, "head")

        async with engine.connect() as connection:
            revision = await connection.scalar(text("SELECT version_num FROM alembic_version"))
            assignments = await connection.scalar(text("SELECT count(*) FROM user_roles"))
        assert revision == "0026_pos_order_site"
        assert assignments == 2
    finally:
        await engine.dispose()
        async with admin_engine.connect() as connection:
            await connection.execution_options(isolation_level="AUTOCOMMIT")
            await connection.execute(
                text(
                    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
                    "WHERE datname = :database AND pid <> pg_backend_pid()"
                ),
                {"database": database},
            )
            await connection.execute(text(f'DROP DATABASE "{database}"'))
        await admin_engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_user_role_null_scope_index_upgrade_and_downgrade() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    command.upgrade(config, "head")
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        command.downgrade(config, "0017_customers")
        async with engine.connect() as connection:
            downgraded = await connection.scalar(
                text("SELECT to_regclass('uq_user_roles_null_scope')")
            )
        assert downgraded is None
        command.upgrade(config, "head")
        async with engine.connect() as connection:
            index_definition = await connection.scalar(
                text(
                    "SELECT indexdef FROM pg_indexes "
                    "WHERE indexname = 'uq_user_roles_null_scope'"
                )
            )
        assert index_definition is not None
        assert "UNIQUE" in index_definition
        assert "WHERE (scope_id IS NULL)" in index_definition
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_user_role_migration_aborts_without_changing_existing_duplicates() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    command.upgrade(config, "head")
    command.downgrade(config, "0017_customers")
    engine = create_async_engine(TEST_DATABASE_URL)
    user_id, role_id = uuid4(), uuid4()
    try:
        async with engine.begin() as connection:
            await connection.execute(
                text(
                    "INSERT INTO users (id, email, password_hash, is_active) "
                    "VALUES (:id, :email, 'not-a-password', true)"
                ),
                {"id": user_id, "email": f"migration-{user_id}@example.test"},
            )
            await connection.execute(
                text("INSERT INTO roles (id, name, is_system) VALUES (:id, :name, false)"),
                {"id": role_id, "name": f"migration-{role_id}"},
            )
            await connection.execute(
                text(
                    "INSERT INTO user_roles (id, user_id, role_id, scope_type, scope_id) "
                    "VALUES (:id, :user, :role, 'global', NULL)"
                ),
                [{"id": uuid4(), "user": user_id, "role": role_id} for _ in range(2)],
            )

        with pytest.raises(RuntimeError, match="duplicate user_roles rows"):
            command.upgrade(config, "head")

        async with engine.connect() as connection:
            count = await connection.scalar(
                text("SELECT count(*) FROM user_roles WHERE user_id = :user AND role_id = :role"),
                {"user": user_id, "role": role_id},
            )
            version = await connection.scalar(text("SELECT version_num FROM alembic_version"))
        assert count == 2
        assert version == "0017_customers"
    finally:
        async with engine.begin() as connection:
            await connection.execute(
                text("DELETE FROM user_roles WHERE user_id = :user"), {"user": user_id}
            )
            await connection.execute(text("DELETE FROM users WHERE id = :user"), {"user": user_id})
            await connection.execute(text("DELETE FROM roles WHERE id = :role"), {"role": role_id})
        await engine.dispose()
    command.upgrade(config, "head")


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_inventory_movement_sign_constraint_and_downgrade() -> None:
    from alembic import command
    from sqlalchemy.exc import IntegrityError

    config = _alembic_config(TEST_DATABASE_URL)
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        command.downgrade(config, "0014_operations_audit")
        command.upgrade(config, "head")

        async with engine.connect() as connection:
            transaction = await connection.begin()
            await connection.execute(text("SET LOCAL session_replication_role = replica"))
            try:
                for movement_type, quantity in (
                    ("receipt", "1"),
                    ("issue", "-1"),
                    ("adjustment", "-1"),
                    ("receipt", "-1"),
                    ("issue", "1"),
                    ("adjustment", "0"),
                ):
                    try:
                        async with connection.begin_nested():
                            await connection.execute(
                                text(
                                    "INSERT INTO inventory_movements "
                                    "(id, owner_party_id, variant_id, location_id, movement_type, "
                                    "quantity, balance_after, reason, idempotency_key, "
                                    "request_fingerprint, created_by) VALUES "
                                    "(:id, :owner, :variant, :location, :kind, :quantity, 0, "
                                    "'test', :key, 'fingerprint', :user)"
                                ),
                                {
                                    "id": uuid4(),
                                    "owner": uuid4(),
                                    "variant": uuid4(),
                                    "location": uuid4(),
                                    "kind": movement_type,
                                    "quantity": quantity,
                                    "key": str(uuid4()),
                                    "user": uuid4(),
                                },
                            )
                    except IntegrityError:
                        if (movement_type, quantity) in {
                            ("receipt", "1"),
                            ("issue", "-1"),
                            ("adjustment", "-1"),
                        }:
                            raise
                    else:
                        if (movement_type, quantity) in {
                            ("receipt", "-1"),
                            ("issue", "1"),
                            ("adjustment", "0"),
                        }:
                            pytest.fail(f"accepted invalid {movement_type} quantity {quantity}")
            finally:
                await transaction.rollback()

    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_order_customer_reference_is_nullable_restrict_and_reversible() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        command.upgrade(config, "head")
        async with engine.connect() as connection:
            column = await connection.execute(
                text(
                    "SELECT is_nullable FROM information_schema.columns "
                    "WHERE table_name = 'orders' AND column_name = 'customer_id'"
                )
            )
            fk_action = await connection.scalar(
                text(
                    "SELECT rc.delete_rule FROM information_schema.referential_constraints rc "
                    "WHERE rc.constraint_name = 'fk_orders_customer_id_customers'"
                )
            )
        assert column.scalar_one() == "YES"
        assert fk_action == "RESTRICT"

        command.downgrade(config, "0018_unique_global_user_roles")
        async with engine.connect() as connection:
            removed = await connection.scalar(
                text(
                    "SELECT count(*) FROM pg_constraint "
                    "WHERE conname = 'fk_orders_customer_id_customers'"
                )
            )
            column_count = await connection.scalar(
                text(
                    "SELECT count(*) FROM information_schema.columns "
                    "WHERE table_name = 'orders' AND column_name = 'customer_id'"
                )
            )
        assert removed == 0
        assert column_count == 0
        command.upgrade(config, "head")
    finally:
        await engine.dispose()
