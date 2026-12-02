"""Order read views expose persisted price snapshots without consulting catalog prices."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

pytestmark = pytest.mark.integration


@pytest.fixture
async def snapshot_http() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured; use scripts/test_suite_docker.py")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Snapshot integration tests require dedicated 'identity_test'")

    from alembic import command
    from alembic.config import Config

    from app.core.config import Environment, Settings
    from app.db import models as _db_models  # noqa: F401
    from app.db.base import Base
    from app.main import create_app
    from app.modules.bom import models as _bom_models  # noqa: F401
    from app.modules.catalog import models as _catalog_models  # noqa: F401
    from app.modules.customers import models as _customer_models  # noqa: F401
    from app.modules.inventory import models as _inventory_models  # noqa: F401
    from app.modules.orders import models as _order_models  # noqa: F401

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        tables = ", ".join(table.name for table in Base.metadata.sorted_tables)
        await connection.execute(
            text(f"TRUNCATE TABLE {tables}, login_rate_limits RESTART IDENTITY CASCADE")
        )
    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=database_url,
            login_rate_limit_secret="snapshot-integration-rate-limit-secret-32-bytes",
            test_stock_confirmation_enabled=True,
        )
    )
    app.state.engine, app.state.session_factory = engine, factory
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            yield client, factory
    finally:
        await engine.dispose()


async def _seed(snapshot_http):
    from app.db.models import Company, Location, Party, Role, User, UserRole
    from app.modules.catalog.models import (
        CatalogProduct,
        CatalogVariant,
        ChannelPrice,
        ChannelProduct,
    )
    from app.modules.identity.security import hash_password
    from app.modules.inventory.models import InventoryBalance
    from app.modules.orders.models import Order, OrderItem

    client, factory = snapshot_http
    suffix = uuid4().hex
    password = "snapshot-integration-password"
    async with factory() as session:
        role = await session.scalar(
            select(Role).where(Role.name == "owner", Role.is_system.is_(True))
        )
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        user = User(email=f"snapshot-{suffix}@example.test", password_hash=hash_password(password))
        company_party = Party(party_type="company", display_name=f"Company {suffix}")
        owner = Party(party_type="natural_person", display_name=f"Owner {suffix}")
        location = Location(name=f"Location {suffix}")
        product = CatalogProduct(name=f"Product {suffix}", product_type="sellable")
        session.add_all([user, company_party, owner, location, product])
        await session.flush()
        company = Company(party_id=company_party.id, name=f"Company {suffix}")
        variant = CatalogVariant(product_id=product.id, sku=suffix, name="Variant")
        session.add_all([company, variant])
        await session.flush()
        now = datetime.now(UTC)
        session.add_all(
            [
                UserRole(user_id=user.id, role_id=role.id, scope_type="global"),
                ChannelProduct(
                    variant_id=variant.id, company_id=company.id, channel="pos", is_published=True
                ),
                ChannelPrice(
                    variant_id=variant.id,
                    company_id=company.id,
                    channel="pos",
                    amount=Decimal("12.34"),
                    currency="COP",
                    valid_from=now - timedelta(days=1),
                    changed_by=user.id,
                ),
                InventoryBalance(
                    owner_party_id=owner.id,
                    variant_id=variant.id,
                    location_id=location.id,
                    quantity=Decimal("5"),
                ),
            ]
        )
        order = Order(company_id=company.id, channel="pos", status="draft", created_by=user.id)
        session.add(order)
        await session.flush()
        item = OrderItem(order_id=order.id, variant_id=variant.id, quantity=Decimal("2"))
        session.add(item)
        await session.commit()
        ids = (user.id, company.id, owner.id, location.id, variant.id, order.id, item.id)
        email = user.email
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text
    return client, factory, {"Authorization": f"Bearer {login.json()['access_token']}"}, ids


async def test_order_reads_return_persisted_snapshot_decimal_strings_and_keep_drafts_null(
    snapshot_http,
) -> None:
    from app.modules.catalog.models import ChannelPrice

    client, factory, auth, ids = await _seed(snapshot_http)
    _, company_id, owner_id, location_id, variant_id, order_id, item_id = ids
    url = f"/api/v1/orders/{order_id}"
    assert (await client.get(url)).status_code == 401
    forbidden = await client.get(url, headers={"Authorization": "Bearer invalid"})
    assert forbidden.status_code == 401
    detail = await client.get(url, headers=auth)
    assert detail.status_code == 200, detail.text
    line = detail.json()["items"][0]
    assert line["unit_price_snapshot"] is None and line["total_snapshot"] is None

    confirmed = await client.post(
        f"{url}/confirm-stock",
        json={
            "allocations": [
                {
                    "item_id": str(item_id),
                    "owner_party_id": str(owner_id),
                    "location_id": str(location_id),
                }
            ]
        },
        headers={**auth, "Idempotency-Key": "snapshot-confirm"},
    )
    assert confirmed.status_code == 200, confirmed.text
    async with factory() as session:
        price = await session.scalar(
            select(ChannelPrice).where(ChannelPrice.variant_id == variant_id)
        )
        assert price is not None
        price.amount = Decimal("99.99")
        await session.commit()

    for response in (
        await client.get(url, headers=auth),
        await client.get(
            "/api/v1/orders",
            params={"company_id": str(company_id), "status": "confirmed"},
            headers=auth,
        ),
    ):
        assert response.status_code == 200, response.text
        order_view = response.json() if isinstance(response.json(), dict) else response.json()[0]
        line = order_view["items"][0]
        assert line["unit_price_snapshot"] == "12.34"
        assert line["total_snapshot"] == "24.68"
        assert isinstance(line["unit_price_snapshot"], str)
        assert isinstance(line["total_snapshot"], str)
        assert "display_name" not in response.text and "Owner " not in response.text

    schema = (await client.get("/openapi.json")).json()
    item_schema = schema["components"]["schemas"]["OrderItemView"]["properties"]
    assert {"unit_price_snapshot", "total_snapshot"} <= item_schema.keys()
