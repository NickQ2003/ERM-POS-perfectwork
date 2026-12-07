"""PostgreSQL integration coverage for read-only POS catalog/stock scope."""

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
from app.db.models import (
    Company,
    Location,
    Party,
    PosAssignment,
    PosSite,
    Role,
    User,
    UserRole,
)
from app.main import create_app
from app.modules.catalog.models import (
    CatalogProduct,
    CatalogVariant,
    ChannelProduct,
)
from app.modules.identity.security import hash_password
from app.modules.inventory.models import InventoryBalance, InventoryReservation

pytestmark = pytest.mark.integration


@pytest.fixture
async def pos_inventory_http() -> (
    AsyncIterator[
        tuple[AsyncClient, async_sessionmaker[AsyncSession], User, dict[str, object], object]
    ]
):
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("POS inventory tests require dedicated 'identity_test'")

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
            pos_inventory_enabled=True,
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
        operator = User(
            email=f"operator-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        outsider = User(
            email=f"outsider-{uuid4()}@example.test",
            password_hash=hash_password("integration-test-password"),
        )
        session.add_all([role, owner, operator, outsider])
        await session.flush()
        session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
        party = Party(party_type="natural_person", display_name="Stock owner")
        seller_party = Party(party_type="company", display_name="Seller")
        session.add_all([party, seller_party])
        await session.flush()
        company = Company(party_id=seller_party.id, name="Seller")
        session.add(company)
        await session.flush()
        site = PosSite(company_id=company.id, name="Site", is_active=True)
        other_site = PosSite(company_id=company.id, name="Other site", is_active=True)
        session.add_all([site, other_site])
        await session.flush()
        session.add_all(
            [
                PosAssignment(
                    user_id=operator.id, site_id=site.id, profile="cajero", is_active=True
                ),
                PosAssignment(
                    user_id=operator.id, site_id=other_site.id, profile="cajero", is_active=True
                ),
                PosAssignment(
                    user_id=outsider.id, site_id=site.id, profile="unknown", is_active=True
                ),
            ]
        )
        location = Location(company_id=company.id, name="Explicit location")
        session.add(location)
        product = CatalogProduct(name="Published", product_type="sellable", is_active=True)
        hidden_product = CatalogProduct(
            name="Not published", product_type="sellable", is_active=True
        )
        session.add_all([product, hidden_product])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku="POS-1", name="Variant", is_active=True)
        hidden_variant = CatalogVariant(
            product_id=hidden_product.id, sku="HIDDEN-1", name="Hidden", is_active=True
        )
        session.add_all([variant, hidden_variant])
        await session.flush()
        session.add(
            ChannelProduct(
                variant_id=variant.id,
                company_id=company.id,
                channel="pos",
                is_published=True,
            )
        )
        session.add(
            InventoryBalance(
                owner_party_id=party.id,
                variant_id=variant.id,
                location_id=location.id,
                quantity=12,
            )
        )
        session.add(
            InventoryReservation(
                owner_party_id=party.id,
                variant_id=variant.id,
                location_id=location.id,
                quantity=3,
                reference="test-reservation",
                reason="test",
                status="active",
                idempotency_key=f"test-{uuid4()}",
                request_fingerprint="0" * 64,
                created_by=owner.id,
            )
        )
        await session.commit()
        ids = {
            "owner_party_id": party.id,
            "location_id": location.id,
            "site_id": site.id,
            "other_site_id": other_site.id,
            "variant_id": variant.id,
            "operator_email": operator.email,
            "outsider_email": outsider.email,
        }

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        try:
            yield client, factory, owner, ids, app
        finally:
            await engine.dispose()


async def _admin_token(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login",
        json={
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def _pos_token(client: AsyncClient, email: str, site_id: str) -> dict[str, str]:
    response = await client.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": site_id,
            "email": email,
            "password": "integration-test-password",
        },
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_explicit_scope_publication_and_read_only_site_isolation(pos_inventory_http) -> None:
    client, _, owner, ids, app = pos_inventory_http
    admin = await _admin_token(client, owner)
    scope_response = await client.put(
        f"/api/v1/pos/inventory/sites/{ids['site_id']}/stock-scope",
        headers=admin,
        json={"owner_party_id": str(ids["owner_party_id"]), "location_id": str(ids["location_id"])},
    )
    assert scope_response.status_code == 200
    assert set(scope_response.json()) == {"site_id", "owner_party_id", "location_id"}

    pos = await _pos_token(client, str(ids["operator_email"]), str(ids["site_id"]))
    response = await client.get("/api/v1/pos/inventory/catalog", headers=pos)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"items", "limit", "offset", "stock_checkout_enabled"}
    assert body["stock_checkout_enabled"] is False
    assert len(body["items"]) == 1
    item = body["items"][0]
    assert item["variant_id"] == str(ids["variant_id"])
    assert item["stock"] == {
        "physical": "12.000000",
        "reserved": "3.000000",
        "available": "9.000000",
    }
    assert "owner_party_id" not in item and "location_id" not in item

    app.state.settings.pos_inventory_enabled = False
    disabled = await client.get("/api/v1/pos/inventory/catalog", headers=pos)
    assert disabled.status_code == 503
    app.state.settings.pos_inventory_enabled = True

    denied_pos = await _pos_token(client, str(ids["outsider_email"]), str(ids["site_id"]))
    denied = await client.get("/api/v1/pos/inventory/catalog", headers=denied_pos)
    assert denied.status_code == 403

    missing_scope = await _pos_token(client, str(ids["operator_email"]), str(ids["other_site_id"]))
    response = await client.get("/api/v1/pos/inventory/catalog", headers=missing_scope)
    assert response.status_code == 409
    provisioned = await client.put(
        f"/api/v1/pos/inventory/sites/{ids['other_site_id']}/stock-scope",
        headers=admin,
        json={"owner_party_id": str(ids["owner_party_id"]), "location_id": str(ids["location_id"])},
    )
    assert provisioned.status_code == 200
    shared = await client.get("/api/v1/pos/inventory/catalog", headers=missing_scope)
    assert shared.json() == body
