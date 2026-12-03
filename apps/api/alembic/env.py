"""Alembic migration environment."""

from __future__ import annotations

import os
from logging.config import fileConfig

from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import async_engine_from_config

from app.core.config import get_settings
from app.db import models  # noqa: F401  (import registers the models in Base.metadata)
from app.db.base import Base
from app.db.test_database_guard import validate_migration_database
from app.modules.bom import models as bom_models  # noqa: F401
from app.modules.cash import models as cash_models  # noqa: F401
from app.modules.cash import pos_models as pos_cash_models  # noqa: F401
from app.modules.catalog import models as catalog_models  # noqa: F401
from app.modules.customers import models as customer_models  # noqa: F401
from app.modules.inventory import models as inventory_models  # noqa: F401
from app.modules.orders import models as orders_models  # noqa: F401
from app.modules.pos import inventory_models as pos_inventory_models  # noqa: F401
from app.modules.workflows import models as workflow_models  # noqa: F401

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

settings = get_settings()
if settings.database_url:
    config.set_main_option("sqlalchemy.url", settings.database_url)
elif not config.get_main_option("sqlalchemy.url", None):
    # Placeholder so `alembic` can still load the environment without a database.
    config.set_main_option("sqlalchemy.url", "postgresql+asyncpg://app:app@db:5432/app")

target_metadata = Base.metadata


def guard_test_migration_database() -> None:
    """Protect configured integration DB migrations from accidental execution."""

    test_database_url = os.getenv("TEST_DATABASE_URL")
    migration_url = config.get_main_option("sqlalchemy.url")
    if test_database_url:
        validate_migration_database(migration_url, test_database_url)


def run_migrations_offline() -> None:
    """Run migrations without a live database connection (SQL generation)."""

    context.configure(
        url=config.get_main_option("sqlalchemy.url"),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection) -> None:
    """Run migrations using a synchronous connection facade."""

    context.configure(
        connection=connection,
        target_metadata=target_metadata,
        compare_type=True,
    )

    with context.begin_transaction():
        context.run_migrations()


async def run_async_migrations() -> None:
    """Create an async engine and run the migrations with it."""

    connectable = async_engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    async with connectable.connect() as connection:
        await connection.run_sync(do_run_migrations)

    await connectable.dispose()


def run_migrations_online() -> None:
    """Run migrations against a live database.

    Alembic commands may be invoked from within an already running event loop
    (for example from an async test), so the coroutine is executed in a
    dedicated thread in that case.
    """

    guard_test_migration_database()

    import asyncio
    from concurrent.futures import ThreadPoolExecutor

    try:
        asyncio.get_running_loop()
    except RuntimeError:
        asyncio.run(run_async_migrations())
        return

    with ThreadPoolExecutor(max_workers=1) as pool:
        pool.submit(lambda: asyncio.run(run_async_migrations())).result()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
