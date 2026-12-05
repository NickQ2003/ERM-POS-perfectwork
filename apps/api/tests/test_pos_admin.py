"""PostgreSQL integration contracts for POS administration endpoints."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db.base import Base
from app.db.models import (
    Company,
    Location,
    Party,
    PosAssignment,
    PosSession,
    PosSite,
    Role,
    User,
    UserRole,
)
from app.main import create_app
from app.modules.identity.security import hash_password, token_digest

pytestmark = pytest.mark.integration


@pytest.fixture
async def pos_admin_http() -> (
    AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession], dict[str, object]]]
):
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    from sqlalchemy.engine import make_url

    if make_url(database_url).database != "identity_test":
        pytest.fail("POS admin tests require dedicated 'identity_test'")
    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
    async with engine.begin() as connection:
        await connection.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))
    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=database_url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        )
    )
    app.state.engine, app.state.session_factory = engine, factory
    async with factory() as session:
        role = Role(name="owner", is_system=True)
        owner = User(
            email=f"owner-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        outsider = User(
            email=f"outsider-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        operator = User(
            email=f"operator-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        session.add_all([role, owner, outsider, operator])
        await session.flush()
        session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
        party = Party(party_type="company", display_name="Company")
        stock_owner = Party(party_type="natural_person", display_name="Stock owner")
        session.add_all([party, stock_owner])
        await session.flush()
        company = Company(party_id=party.id, name="Company")
        session.add(company)
        await session.flush()
        active = PosSite(company_id=company.id, name="Active", is_active=True)
        inactive = PosSite(company_id=company.id, name="Inactive", is_active=False)
        session.add_all([active, inactive])
        await session.flush()
        assignment = PosAssignment(
            user_id=operator.id, site_id=active.id, profile="cajero", is_active=False
        )
        session.add(assignment)
        location = Location(company_id=company.id, name="Location")
        session.add(location)
        await session.commit()
        ids = {
            "owner": owner,
            "outsider": outsider,
            "operator": operator,
            "active": active.id,
            "inactive": inactive.id,
            "assignment": assignment.id,
            "party": stock_owner.id,
            "location": location.id,
        }
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        try:
            yield client, factory, ids
        finally:
            await engine.dispose()


async def _token(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "integration-test-password"}
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_admin_lists_inactive_sites_assignments_and_scope_and_denies_non_owner(
    pos_admin_http,
) -> None:
    client, _, ids = pos_admin_http
    owner_headers = await _token(client, ids["owner"])
    outsider_headers = await _token(client, ids["outsider"])
    sites = await client.get("/api/v1/pos/admin/sites", headers=owner_headers)
    assert sites.status_code == 200
    assert [site["name"] for site in sites.json()] == ["Active", "Inactive"]
    assert sites.json()[0]["company"]["name"] == "Company"
    assignments = await client.get(
        f"/api/v1/pos/sites/{ids['active']}/assignments", headers=owner_headers
    )
    assert assignments.status_code == 200
    assert assignments.json()[0]["is_active"] is False
    scope = await client.get(
        f"/api/v1/pos/inventory/sites/{ids['active']}/stock-scope", headers=owner_headers
    )
    assert scope.status_code == 200
    assert scope.json() == {
        "site_id": str(ids["active"]),
        "owner_party_id": None,
        "location_id": None,
    }
    for path in (
        "/api/v1/pos/admin/sites",
        f"/api/v1/pos/sites/{ids['active']}/assignments",
        f"/api/v1/pos/inventory/sites/{ids['active']}/stock-scope",
    ):
        assert (await client.get(path, headers=outsider_headers)).status_code == 403


async def test_reactivation_of_inactive_assignment_does_not_revive_pos_sessions(
    pos_admin_http,
) -> None:
    client, factory, ids = pos_admin_http
    headers = await _token(client, ids["owner"])
    session_token = "session-token-before-reactivation"
    async with factory() as session:
        pos_session = PosSession(
            token_hash=token_digest(session_token),
            user_id=ids["operator"].id,
            site_id=ids["active"],
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )
        session.add(pos_session)
        await session.commit()
    reactivated = await client.post(
        f"/api/v1/pos/sites/{ids['active']}/assignments",
        headers=headers,
        json={"user_id": str(ids["operator"].id), "profile": "supervisor"},
    )
    assert reactivated.status_code == 201
    async with factory() as session:
        assignment = await session.get(PosAssignment, ids["assignment"])
        assert (
            assignment is not None and assignment.is_active and assignment.profile == "supervisor"
        )
    active_duplicate = await client.post(
        f"/api/v1/pos/sites/{ids['active']}/assignments",
        headers=headers,
        json={"user_id": str(ids["operator"].id), "profile": "cajero"},
    )
    assert active_duplicate.status_code == 409
    assert (
        await client.get(
            "/api/v1/pos/auth/me", headers={"Authorization": f"Bearer {session_token}"}
        )
    ).status_code == 401
