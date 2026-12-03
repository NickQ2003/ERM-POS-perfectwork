"""PostgreSQL integration coverage for the repeatable audit migration."""

from __future__ import annotations

import os
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine
from tests.test_migrations import _alembic_config

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_downgrade_and_upgrade_without_duplicates() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    command.upgrade(config, "head")
    command.downgrade(config, "0015_inventory_movement_sign")
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.connect() as connection:
            constraint = await connection.scalar(
                text(
                    "SELECT count(*) FROM pg_constraint "
                    "WHERE conname = 'uq_operation_audit_event_resource'"
                )
            )
        assert constraint == 1
    finally:
        await engine.dispose()
    command.upgrade(config, "head")


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
async def test_downgrade_with_duplicate_audit_events_rolls_back_without_data_loss() -> None:
    from alembic import command

    config = _alembic_config(TEST_DATABASE_URL)
    command.upgrade(config, "head")
    action, resource_type, resource_id = "test_repeat", "migration_test", uuid4()
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.begin() as connection:
            for _ in range(2):
                await connection.execute(
                    text(
                        "INSERT INTO operation_audit_events "
                        "(id, action, actor_id, resource_type, resource_id, company_id) "
                        "VALUES (:id, :action, :actor, :type, :resource, :company)"
                    ),
                    {
                        "id": uuid4(),
                        "action": action,
                        "actor": uuid4(),
                        "type": resource_type,
                        "resource": resource_id,
                        "company": uuid4(),
                    },
                )

        with pytest.raises(RuntimeError, match="duplicate operation audit events"):
            command.downgrade(config, "0015_inventory_movement_sign")

        async with engine.connect() as connection:
            rows = await connection.execute(
                text(
                    "SELECT id FROM operation_audit_events "
                    "WHERE action = :action AND resource_type = :type AND resource_id = :resource "
                    "ORDER BY id"
                ),
                {"action": action, "type": resource_type, "resource": resource_id},
            )
            version = await connection.scalar(text("SELECT version_num FROM alembic_version"))
            constraint = await connection.scalar(
                text(
                    "SELECT count(*) FROM pg_constraint "
                    "WHERE conname = 'uq_operation_audit_event_resource'"
                )
            )
        assert len(rows.fetchall()) == 2
        from alembic.script import ScriptDirectory

        assert version == ScriptDirectory.from_config(config).get_current_head()
        assert constraint == 0
    finally:
        await engine.dispose()
