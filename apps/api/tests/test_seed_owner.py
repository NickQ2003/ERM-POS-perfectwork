"""PostgreSQL integration tests for the owner bootstrap command."""

from __future__ import annotations

import os
import uuid

import pytest
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.db.base import Base
from app.db.models import Role, User, UserRole
from app.db.session import create_session_factory
from app.modules.identity.security import hash_password, normalize_email
from app.modules.identity.seed_owner import seed_owner

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")


@pytest.fixture
async def isolated_database(monkeypatch: pytest.MonkeyPatch):
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not configured")
    base_url = make_url(TEST_DATABASE_URL)
    database = f"seed_owner_{uuid.uuid4().hex}"
    admin_engine = create_async_engine(base_url)
    async with admin_engine.connect() as connection:
        await connection.execution_options(isolation_level="AUTOCOMMIT")
        await connection.execute(text(f'CREATE DATABASE "{database}"'))
    scoped_url = base_url.set(database=database)
    engine = create_async_engine(scoped_url)
    try:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.create_all)
        monkeypatch.setenv("APP_DATABASE_URL", scoped_url.render_as_string(hide_password=False))
        monkeypatch.setenv("APP_OWNER_EMAIL", "Owner.New@example.test")
        monkeypatch.setenv("APP_OWNER_PASSWORD", "fictional-integration-password")
        get_settings.cache_clear()
        yield engine
    finally:
        get_settings.cache_clear()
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
async def test_first_run_creates_owner_and_rerun_is_idempotent(
    isolated_database, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    await seed_owner()
    async with create_session_factory(isolated_database)() as session:
        user = await session.scalar(select(User).where(User.email == "owner.new@example.test"))
        role = await session.scalar(select(Role).where(Role.name == "owner"))
        assert user is not None and role is not None
        original_hash = user.password_hash
        assignment = await session.scalar(
            select(UserRole).where(UserRole.user_id == user.id, UserRole.role_id == role.id)
        )
        assert assignment is not None

    monkeypatch.setenv("APP_OWNER_PASSWORD", "different-fictional-password")
    await seed_owner()
    output = capsys.readouterr().out
    assert "fictional-integration-password" not in output
    assert "different-fictional-password" not in output
    async with create_session_factory(isolated_database)() as session:
        user = await session.scalar(select(User).where(User.email == "owner.new@example.test"))
        assert user is not None
        assert user.password_hash == original_hash


@pytest.mark.integration
async def test_existing_non_owner_is_rejected_without_creating_owner(isolated_database) -> None:
    async with create_session_factory(isolated_database)() as session:
        user = User(
            email=normalize_email("owner.new@example.test"),
            password_hash=hash_password("existing-fictional-password"),
            is_active=True,
        )
        session.add(user)
        await session.commit()

    with pytest.raises(SystemExit, match="refusing promotion"):
        await seed_owner()
    async with create_session_factory(isolated_database)() as session:
        user_count = len((await session.scalars(select(User))).all())
        assert user_count == 1
