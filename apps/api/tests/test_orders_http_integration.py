"""HTTP integration coverage for the ``GET /orders`` date filters on PostgreSQL.

The date filters of ``GET /orders`` must reject time-zone-naive timestamps and
inverted ranges with ``422`` instead of failing with a server error, and they
must honour explicit UTC offsets when the range is valid.
"""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import Company, Party, Role, User, UserRole
from app.main import create_app
from app.modules.bom import models as _bom_models  # noqa: F401
from app.modules.catalog import models as _catalog_models  # noqa: F401
from app.modules.identity.security import hash_password
from app.modules.inventory import models as _inventory_models  # noqa: F401
from app.modules.orders import models as _order_models  # noqa: F401
from app.modules.orders.models import Order

pytestmark = pytest.mark.integration

PASSWORD = "integration-test-password"


@pytest.fixture
async def orders_http() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Orders HTTP integration tests require the dedicated 'identity_test' database")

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
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        try:
            yield client, factory
        finally:
            await engine.dispose()


async def _owner_auth(
    client: AsyncClient, factory: async_sessionmaker[AsyncSession]
) -> tuple[dict[str, str], UUID]:
    """Create a global owner and return its bearer header and user id."""

    email = f"owner-{uuid4()}@example.test"
    async with factory() as session:
        user = User(email=email, password_hash=hash_password(PASSWORD), is_active=True)
        session.add(user)
        await session.flush()
        role = await session.scalar(select(Role).where(Role.name == "owner"))
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
        owner_id = user.id

    response = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}, owner_id


async def _seed_company_with_orders(
    factory: async_sessionmaker[AsyncSession],
    owner_id: UUID,
    created_at_values: list[datetime],
) -> tuple[str, list[str]]:
    """Create a company with one draft order per requested instant."""

    async with factory() as session:
        party = Party(party_type="company", display_name=f"Orders filter company {uuid4()}")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Orders filter company {uuid4()}")
        session.add(company)
        await session.flush()
        orders = [
            Order(
                company_id=company.id,
                channel="pos",
                status="draft",
                created_by=owner_id,
                created_at=created_at,
            )
            for created_at in created_at_values
        ]
        session.add_all(orders)
        await session.commit()
        return str(company.id), [str(order.id) for order in orders]


async def test_get_orders_rejects_date_filters_without_timezone(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    company_id, _ = await _seed_company_with_orders(
        factory, owner_id, [datetime(2026, 1, 1, 12, tzinfo=UTC)]
    )

    for filters in (
        {"created_from": "2026-01-01T00:00:00"},
        {"created_to": "2026-01-01T00:00:00"},
        {"created_from": "2026-01-01T00:00:00", "created_to": "2026-01-02T00:00:00Z"},
    ):
        response = await client.get(
            "/api/v1/orders",
            params={"company_id": company_id, **filters},
            headers=auth,
        )
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == "validation_error"
        assert error["status_code"] == 422
        assert "timezone" in error["message"].lower()


async def test_get_orders_rejects_mixed_aware_and_naive_filters_without_server_error(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    company_id, _ = await _seed_company_with_orders(
        factory, owner_id, [datetime(2026, 1, 1, 12, tzinfo=UTC)]
    )

    # A naive/aware mix used to reach the range comparison and fail with an
    # unhandled TypeError (HTTP 500). It must be rejected as a validation error.
    for filters in (
        {"created_from": "2026-01-01T00:00:00Z", "created_to": "2026-01-02T00:00:00"},
        {"created_from": "2026-01-01T00:00:00", "created_to": "2026-01-02T00:00:00Z"},
    ):
        response = await client.get(
            "/api/v1/orders",
            params={"company_id": company_id, **filters},
            headers=auth,
        )
        assert response.status_code == 422, response.text
        assert response.status_code != 500
        error = response.json()["error"]
        assert error["code"] == "validation_error"
        assert error["status_code"] == 422
        assert "timezone" in error["message"].lower()


async def test_get_orders_accepts_date_filters_with_explicit_utc_offset(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    company_id, order_ids = await _seed_company_with_orders(
        factory,
        owner_id,
        [datetime(2026, 1, 1, 12, tzinfo=UTC), datetime(2026, 1, 1, 20, tzinfo=UTC)],
    )

    # 00:00-05:00 is 05:00Z and 07:00-05:00 is 12:00Z: only the first order
    # belongs to the window when the offset is applied, and no order belongs to
    # it when the wall clock is read as UTC.
    window = await client.get(
        "/api/v1/orders",
        params={
            "company_id": company_id,
            "created_from": "2026-01-01T00:00:00-05:00",
            "created_to": "2026-01-01T07:00:00-05:00",
        },
        headers=auth,
    )
    assert window.status_code == 200, window.text
    assert [item["id"] for item in window.json()] == [order_ids[0]]

    # A half-hour offset is accepted too: 17:30+05:30 is 12:00Z.
    lower_bound = await client.get(
        "/api/v1/orders",
        params={
            "company_id": company_id,
            "created_from": "2026-01-01T17:30:00+05:30",
        },
        headers=auth,
    )
    assert lower_bound.status_code == 200, lower_bound.text
    assert {item["id"] for item in lower_bound.json()} == set(order_ids)

    # 14:30+05:30 is 09:00Z, before every seeded order.
    upper_bound = await client.get(
        "/api/v1/orders",
        params={
            "company_id": company_id,
            "created_to": "2026-01-01T14:30:00+05:30",
        },
        headers=auth,
    )
    assert upper_bound.status_code == 200, upper_bound.text
    assert upper_bound.json() == []


async def test_get_orders_rejects_inverted_date_range(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    company_id, order_ids = await _seed_company_with_orders(
        factory, owner_id, [datetime(2026, 1, 1, 12, tzinfo=UTC)]
    )

    for filters in (
        {"created_from": "2026-01-02T00:00:00Z", "created_to": "2026-01-01T00:00:00Z"},
        # 12:00-05:00 is 17:00Z, after 12:00Z.
        {"created_from": "2026-01-01T12:00:00-05:00", "created_to": "2026-01-01T12:00:00Z"},
    ):
        response = await client.get(
            "/api/v1/orders",
            params={"company_id": company_id, **filters},
            headers=auth,
        )
        assert response.status_code == 422, response.text
        error = response.json()["error"]
        assert error["code"] == "validation_error"
        assert error["status_code"] == 422
        assert "created_from" in error["message"]

    # The same instant written with two different offsets is not inverted.
    same_instant = await client.get(
        "/api/v1/orders",
        params={
            "company_id": company_id,
            "created_from": "2026-01-01T07:00:00-05:00",
            "created_to": "2026-01-01T12:00:00Z",
        },
        headers=auth,
    )
    assert same_instant.status_code == 200, same_instant.text
    assert [item["id"] for item in same_instant.json()] == order_ids
