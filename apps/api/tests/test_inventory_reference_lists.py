"""HTTP integration tests for inventory owner and location selectors."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db.base import Base
from app.db.models import Location, Party, Role, User, UserRole
from app.main import create_app
from app.modules.identity.security import hash_password

pytestmark = pytest.mark.integration


@pytest.fixture
async def reference_lists_http() -> (
    AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession], User, User]]
):
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Inventory HTTP integration tests require dedicated 'identity_test'")

    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
        await connection.execute(text(f"TRUNCATE TABLE {tables} RESTART IDENTITY CASCADE"))

    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=database_url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        )
    )
    app.state.engine = engine
    app.state.session_factory = factory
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
        session.add_all([role, owner, outsider])
        await session.flush()
        session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
        await session.commit()
        await session.refresh(owner)
        await session.refresh(outsider)
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            try:
                yield client, factory, owner, outsider
            finally:
                await engine.dispose()


async def _token(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": user.email, "password": "integration-test-password"},
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_reference_lists_require_global_owner(
    reference_lists_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], User, User],
) -> None:
    client, _, _, outsider = reference_lists_http
    assert (await client.get("/api/v1/inventory/owners")).status_code == 401
    headers = await _token(client, outsider)
    assert (await client.get("/api/v1/inventory/owners", headers=headers)).status_code == 403
    assert (await client.get("/api/v1/inventory/locations", headers=headers)).status_code == 403


async def test_reference_lists_are_minimal_global_and_paginated(
    reference_lists_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], User, User],
) -> None:
    client, factory, owner, _ = reference_lists_http
    headers = await _token(client, owner)
    async with factory() as session:
        person = Party(party_type="natural_person", display_name="Natural Person")
        company_party = Party(party_type="company", display_name="Company Party")
        session.add_all([person, company_party])
        await session.flush()
        from app.db.models import Company

        company = Company(party_id=company_party.id, name="Company")
        session.add(company)
        await session.flush()
        locations = [
            Location(name=f"Location {index}", company_id=company.id) for index in range(3)
        ]
        unowned = Location(name="Unassigned location")
        session.add_all([*locations, unowned])
        await session.commit()

        owners_response = await client.get(
            "/api/v1/inventory/owners?limit=1&offset=0", headers=headers
        )
        assert owners_response.status_code == 200
        owner_items = owners_response.json()
        assert owner_items == [{"id": str(person.id), "display_name": "Natural Person"}]
        assert "email" not in owner_items[0]

        next_page = await client.get("/api/v1/inventory/owners?limit=1&offset=1", headers=headers)
        assert next_page.json() == []

        response = await client.get("/api/v1/inventory/locations?limit=2&offset=0", headers=headers)
        assert response.status_code == 200
        items = response.json()
        assert len(items) == 2
        assert all(set(item) == {"id", "name"} for item in items)
        assert all("company_id" not in item for item in items)
        all_locations = await client.get("/api/v1/inventory/locations?limit=100", headers=headers)
        assert {item["name"] for item in all_locations.json()} == {
            "Location 0",
            "Location 1",
            "Location 2",
            "Unassigned location",
        }


async def test_reference_list_pagination_bounds_are_validated(
    reference_lists_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], User, User],
) -> None:
    client, _, owner, _ = reference_lists_http
    headers = await _token(client, owner)
    owners = await client.get("/api/v1/inventory/owners?limit=0", headers=headers)
    locations = await client.get("/api/v1/inventory/locations?limit=501", headers=headers)
    assert owners.status_code == 422
    assert locations.status_code == 422
