"""HTTP integration tests for company-scoped RBAC helpers (test-only routes)."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from fastapi import APIRouter, Depends, HTTPException
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import (
    Company,
    Party,
    Permission,
    PermissionOverride,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.db.session import get_session
from app.main import create_app
from app.modules.identity.permissions import has_permission
from app.modules.identity.router import current_user
from app.modules.identity.security import hash_password

pytestmark = pytest.mark.integration


@pytest.fixture
async def scoped_rbac_http() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("RBAC HTTP integration tests require the dedicated 'identity_test' database")

    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    table_names = [table.name for table in Base.metadata.sorted_tables]
    async with engine.begin() as connection:
        await connection.execute(
            text(
                f"TRUNCATE TABLE {', '.join(table_names)}, login_rate_limits "
                "RESTART IDENTITY CASCADE"
            )
        )

    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=database_url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        )
    )
    app.state.engine = engine
    app.state.session_factory = factory

    test_router = APIRouter()

    @test_router.get("/__test/rbac/company/{company_id}")
    async def company_access(
        company_id: str,
        user: User = Depends(current_user),
        session: AsyncSession = Depends(get_session),
    ) -> dict[str, bool]:
        allowed = await has_permission(session, user, "reports", "read", "company", company_id)
        if not allowed:
            raise HTTPException(403, "Permission denied")
        return {"allowed": True}

    @test_router.get("/__test/rbac/global")
    async def global_access(
        user: User = Depends(current_user),
        session: AsyncSession = Depends(get_session),
    ) -> dict[str, bool]:
        allowed = await has_permission(session, user, "reports", "read")
        if not allowed:
            raise HTTPException(403, "Permission denied")
        return {"allowed": True}

    app.include_router(test_router)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        try:
            yield client, factory
        finally:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        f"TRUNCATE TABLE {', '.join(table_names)}, login_rate_limits "
                        "RESTART IDENTITY CASCADE"
                    )
                )
            await engine.dispose()


async def test_http_company_scopes_globals_invalid_scope_deny_and_fake_owner(
    scoped_rbac_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = scoped_rbac_http
    async with factory() as session:
        party_a, party_b = (
            Party(party_type="company", display_name="Fictional A"),
            Party(party_type="company", display_name="Fictional B"),
        )
        session.add_all([party_a, party_b])
        await session.flush()
        company_a = Company(party_id=party_a.id, name=f"Fictional A {uuid4()}")
        company_b = Company(party_id=party_b.id, name=f"Fictional B {uuid4()}")
        reader = User(
            email=f"reader-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        denied_reader = User(
            email=f"company-denied-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        global_reader = User(
            email=f"global-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        global_denied = User(
            email=f"denied-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        fake_owner = User(
            email=f"fake-owner-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        session.add_all(
            [company_a, company_b, reader, denied_reader, global_reader, global_denied, fake_owner]
        )
        await session.flush()
        permission = Permission(resource="reports", action="read")
        company_role = Role(name=f"company-reader-{uuid4().hex}", is_system=False)
        global_role = Role(name=f"global-reader-{uuid4().hex}", is_system=False)
        false_owner_role = Role(name="owner", is_system=False)
        session.add_all([permission, company_role, global_role, false_owner_role])
        await session.flush()
        session.add_all(
            [
                UserRole(
                    user_id=reader.id,
                    role_id=company_role.id,
                    scope_type="company",
                    scope_id=str(company_a.id),
                ),
                UserRole(
                    user_id=denied_reader.id,
                    role_id=company_role.id,
                    scope_type="company",
                    scope_id=str(company_a.id),
                ),
                RolePermission(
                    role_id=company_role.id, permission_id=permission.id, scope_type="company"
                ),
                UserRole(user_id=global_reader.id, role_id=global_role.id, scope_type="global"),
                RolePermission(
                    role_id=global_role.id, permission_id=permission.id, scope_type="global"
                ),
                UserRole(user_id=fake_owner.id, role_id=false_owner_role.id, scope_type="global"),
                PermissionOverride(
                    user_id=denied_reader.id,
                    permission_id=permission.id,
                    granted=False,
                    scope_type="company",
                    scope_id=str(company_a.id),
                    changed_by=global_reader.id,
                ),
            ]
        )
        await session.commit()
        company_a_id, company_b_id = str(company_a.id), str(company_b.id)
        users = (reader, denied_reader, global_reader, global_denied, fake_owner)

    tokens: dict[str, dict[str, str]] = {}
    for user in users:
        response = await client.post(
            "/api/v1/auth/login",
            json={"email": user.email, "password": "integration-test-password"},
        )
        assert response.status_code == 200
        tokens[user.email] = {"Authorization": f"Bearer {response.json()['access_token']}"}

    company_auth, company_deny_auth, global_auth, denied_auth, fake_owner_auth = (
        tokens[user.email] for user in users
    )
    assert (
        await client.get(f"/__test/rbac/company/{company_a_id}", headers=company_auth)
    ).status_code == 200
    assert (
        await client.get(f"/__test/rbac/company/{company_b_id}", headers=company_auth)
    ).status_code == 403
    assert (
        await client.get(f"/__test/rbac/company/{company_a_id}", headers=company_deny_auth)
    ).status_code == 403
    assert (await client.get("/__test/rbac/global", headers=global_auth)).status_code == 200
    assert (
        await client.get(f"/__test/rbac/company/{company_a_id}", headers=global_auth)
    ).status_code == 200
    assert (await client.get("/__test/rbac/global", headers=denied_auth)).status_code == 403
    assert (await client.get("/__test/rbac/global", headers=fake_owner_auth)).status_code == 403
    assert (
        await client.get("/__test/rbac/company/not-a-uuid", headers=global_auth)
    ).status_code == 403
    missing_company = await client.get(f"/__test/rbac/company/{uuid4()}", headers=global_auth)
    assert missing_company.status_code == 403
