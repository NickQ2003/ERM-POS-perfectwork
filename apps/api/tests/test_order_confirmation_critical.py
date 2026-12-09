"""Real PostgreSQL HTTP contract tests for stock order confirmation."""

from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

pytestmark = pytest.mark.integration
PASSWORD = "confirmation-integration-password"


@pytest.fixture
async def confirmation_http(
    request: pytest.FixtureRequest,
) -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Order confirmation tests require dedicated 'identity_test'")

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
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
            test_stock_confirmation_enabled=bool(getattr(request, "param", False)),
            pos_orders_enabled=True,
            pos_inventory_enabled=True,
            pos_cash_enabled=True,
        )
    )
    app.state.engine, app.state.session_factory = engine, factory
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            yield client, factory
    finally:
        await engine.dispose()


async def _owner(
    client: AsyncClient, factory: async_sessionmaker[AsyncSession]
) -> tuple[dict[str, str], UUID]:
    from app.db.models import Role, User, UserRole
    from app.modules.identity.security import hash_password

    email = f"confirm-{uuid4()}@example.test"
    async with factory() as session:
        role = await session.scalar(
            select(Role).where(Role.name == "owner", Role.is_system.is_(True))
        )
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        user = User(email=email, password_hash=hash_password(PASSWORD))
        session.add(user)
        await session.flush()
        session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
        user_id = user.id
    login = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert login.status_code == 200, login.text
    return {"Authorization": f"Bearer {login.json()['access_token']}"}, user_id


async def _catalog(
    factory: async_sessionmaker[AsyncSession],
    actor_id: UUID,
    *,
    stock: str = "10",
    prices: tuple[str, ...] = ("5.25",),
    duplicate_active_price: bool = False,
) -> tuple[str, str, str, list[str]]:
    """Seed a shared company/owner/location and variants, each with physical stock."""
    from app.db.models import Company, Location, Party
    from app.modules.catalog.models import (
        CatalogProduct,
        CatalogVariant,
        ChannelPrice,
        ChannelProduct,
    )
    from app.modules.inventory.models import InventoryBalance

    suffix = uuid4().hex
    async with factory() as session:
        company_party = Party(party_type="company", display_name=f"Company {suffix}")
        owner = Party(party_type="natural_person", display_name=f"Owner {suffix}")
        location = Location(name=f"Location {suffix}")
        product = CatalogProduct(name=f"Product {suffix}", product_type="sellable")
        session.add_all([company_party, owner, location, product])
        await session.flush()
        company = Company(party_id=company_party.id, name=f"Company {suffix}")
        session.add(company)
        await session.flush()
        variants = [
            CatalogVariant(product_id=product.id, sku=f"{suffix}-{i}", name=f"Variant {i}")
            for i in range(len(prices))
        ]
        session.add_all(variants)
        await session.flush()
        now = datetime.now(UTC)
        for variant, amount in zip(variants, prices, strict=True):
            session.add(
                ChannelProduct(
                    variant_id=variant.id, company_id=company.id, channel="pos", is_published=True
                )
            )
            session.add(
                ChannelPrice(
                    variant_id=variant.id,
                    company_id=company.id,
                    channel="pos",
                    amount=Decimal(amount),
                    currency="COP",
                    valid_from=now - timedelta(days=1),
                    changed_by=actor_id,
                )
            )
            if duplicate_active_price:
                session.add(
                    ChannelPrice(
                        variant_id=variant.id,
                        company_id=company.id,
                        channel="pos",
                        amount=Decimal(amount) + 1,
                        currency="COP",
                        valid_from=now - timedelta(hours=1),
                        changed_by=actor_id,
                    )
                )
            session.add(
                InventoryBalance(
                    owner_party_id=owner.id,
                    variant_id=variant.id,
                    location_id=location.id,
                    quantity=Decimal(stock),
                )
            )
        await session.commit()
        return (
            str(company.id),
            str(owner.id),
            str(location.id),
            [str(variant.id) for variant in variants],
        )


async def _order(
    factory: async_sessionmaker[AsyncSession],
    actor_id: UUID,
    company_id: str,
    variant_ids: list[str],
    quantities: tuple[str, ...],
    *,
    channel: str = "pos",
) -> tuple[str, list[str]]:
    from app.modules.orders.models import Order, OrderItem

    async with factory() as session:
        order = Order(
            company_id=UUID(company_id), channel=channel, status="draft", created_by=actor_id
        )
        session.add(order)
        await session.flush()
        items = [
            OrderItem(order_id=order.id, variant_id=UUID(variant_id), quantity=Decimal(quantity))
            for variant_id, quantity in zip(variant_ids, quantities, strict=True)
        ]
        session.add_all(items)
        await session.commit()
        return str(order.id), [str(item.id) for item in items]


def _payload(item_ids: list[str], owner_id: str, location_id: str) -> dict[str, object]:
    return {
        "allocations": [
            {"item_id": item, "owner_party_id": owner_id, "location_id": location_id}
            for item in item_ids
        ]
    }


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_pos_stock_checkout_reuses_order_and_reserves_once(confirmation_http) -> None:
    from app.db.models import PosAssignment, PosSite, User
    from app.modules.identity.security import hash_password
    from app.modules.inventory.models import InventoryBalance, InventoryReservation
    from app.modules.pos.inventory_models import PosSiteStockScope

    client, factory = confirmation_http
    owner_auth, actor_id = await _owner(client, factory)
    company_id, owner_id, location_id, variants = await _catalog(factory, actor_id)
    email = f"cashier-{uuid4()}@example.test"
    async with factory.begin() as session:
        operator = User(email=email, password_hash=hash_password(PASSWORD))
        local = PosSite(company_id=UUID(company_id), name="Local")
        other = PosSite(company_id=UUID(company_id), name="Otra sede")
        session.add_all([operator, local, other])
        await session.flush()
        sites = (str(local.id), str(other.id))
        for site in (local, other):
            session.add(PosAssignment(user_id=operator.id, site_id=site.id, profile="cajero"))
            session.add(
                PosSiteStockScope(
                    site_id=site.id, owner_party_id=UUID(owner_id), location_id=UUID(location_id)
                )
            )

    async def pos_auth(site_id: str) -> dict[str, str]:
        login = await client.post(
            "/api/v1/pos/auth/login",
            json={"site_id": site_id, "email": email, "password": PASSWORD},
        )
        assert login.status_code == 200, login.text
        return {"Authorization": f"Bearer {login.json()['access_token']}"}

    auth, other_auth = [await pos_auth(site_id) for site_id in sites]
    catalog = await client.get("/api/v1/pos/inventory/catalog", headers=auth)
    assert catalog.status_code == 200, catalog.text
    draft = await client.post(
        "/api/v1/pos/orders",
        json={"items": [{"variant_id": variants[0], "quantity": "2"}]},
        headers={**auth, "Idempotency-Key": "pos-checkout-draft"},
    )
    assert draft.status_code == 201, draft.text
    order = draft.json()
    url = f"/api/v1/pos/orders/{order['id']}/confirm-stock"
    line = {"item_id": order["items"][0]["id"], "quantity": "2", "unit_price": "5.25"}
    payload = {"items": [line]}
    key = {"Idempotency-Key": "pos-checkout"}
    assert (await client.post(url, json=payload, headers={**auth, **key})).status_code == 409
    assert (await client.post(url, json=payload, headers={**other_auth, **key})).status_code == 404
    assert (await client.post(url, json=payload, headers={**owner_auth, **key})).status_code == 401
    opened = await client.post(
        "/api/v1/pos/cash/sessions",
        json={"opening_amount": "10.00"},
        headers={**auth, "Idempotency-Key": "cash-for-checkout"},
    )
    assert opened.status_code == 201, opened.text
    for outdated in ({**line, "unit_price": "4.25"}, {**line, "quantity": "1"}):
        assert (
            await client.post(url, json={"items": [outdated]}, headers={**auth, **key})
        ).status_code == 409
    assert catalog.json()["items"][0]["unit_price"] == "5.25"
    confirmed = await client.post(url, json=payload, headers={**auth, **key})
    assert confirmed.status_code == 200, confirmed.text
    assert confirmed.json()["prices"][0]["total"] == "10.50"
    replay = await client.post(url, json=payload, headers={**auth, **key})
    assert replay.json() == confirmed.json()
    assert (
        await client.post(url, json=payload, headers={**auth, "Idempotency-Key": "repeat-new"})
    ).status_code == 409
    shared = await client.get("/api/v1/pos/inventory/catalog", headers=other_auth)
    assert shared.json()["items"][0]["stock"]["available"] == "8.000000"
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(InventoryReservation)) == 1
        assert await session.scalar(select(InventoryBalance.quantity)) == Decimal("10")

    order_path = f"/api/v1/pos/orders/{order['id']}"
    assert (await client.get(f"{order_path}/stock-sale", headers=other_auth)).status_code == 404
    assert (
        await client.post(
            f"{order_path}/deliver-stock", headers={**auth, "Idempotency-Key": "deliver"}
        )
    ).status_code == 409
    for amount, balance in (("4.00", "6.50"), ("6.50", "0.00")):
        headers = {**auth, "Idempotency-Key": f"payment-{amount}"}
        payment = await client.post(
            f"{order_path}/payments", json={"amount": amount}, headers=headers
        )
        assert payment.status_code == 201, payment.text
        assert payment.json()["balance"] == balance
        replay = await client.post(
            f"{order_path}/payments", json={"amount": amount}, headers=headers
        )
        assert replay.status_code == 201 and replay.json() == payment.json()
    delivered = await client.post(
        f"{order_path}/deliver-stock", headers={**auth, "Idempotency-Key": "deliver"}
    )
    assert delivered.status_code == 200, delivered.text
    assert delivered.json()["delivered_at"] is not None
    assert delivered.json()["balance"] == "0.00"
    assert len(delivered.json()["payments"]) == 2
    assert (
        await client.post(
            f"{order_path}/deliver-stock", headers={**auth, "Idempotency-Key": "deliver"}
        )
    ).json() == delivered.json()
    shared = await client.get("/api/v1/pos/inventory/catalog", headers=other_auth)
    assert shared.json()["items"][0]["stock"] == {
        "physical": "8.000000",
        "reserved": "0",
        "available": "8.000000",
    }
    cash_url = "/api/v1/pos/cash/sessions"
    cash_id = opened.json()["id"]
    closed = await client.post(
        f"{cash_url}/{cash_id}/close",
        json={"closing_amount": "20.00"},
        headers={**auth, "Idempotency-Key": "close-stock-sale"},
    )
    assert closed.status_code == 200, closed.text
    cash = (await client.get(cash_url, headers=auth)).json()["items"][0]
    assert cash["sales_cash_amount"] == "10.50"
    assert cash["expected_cash_amount"] == "20.50"
    assert cash["closing_difference"] == "-0.50"


async def test_disabled_gate_returns_503_without_writes(confirmation_http) -> None:
    from app.modules.inventory.models import InventoryReservation
    from app.modules.orders.models import Order, OrderItem

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id)
    order_id, items = await _order(factory, actor_id, company, variants, ("2",))
    response = await client.post(
        f"/api/v1/orders/{order_id}/confirm-stock",
        json=_payload(items, owner, location),
        headers={**auth, "Idempotency-Key": "disabled-confirm"},
    )
    assert response.status_code == 503, response.text
    async with factory() as session:
        order = await session.get(Order, UUID(order_id))
        item = await session.get(OrderItem, UUID(items[0]))
        assert order is not None and order.status == "draft" and order.confirmed_at is None
        assert item is not None and item.unit_price_snapshot is None and item.total_snapshot is None
        assert await session.scalar(select(func.count()).select_from(InventoryReservation)) == 0


async def test_product_pipeline_pins_workflow_versions_in_order(confirmation_http) -> None:
    from app.modules.catalog.models import CatalogProduct
    from app.modules.workflows.models import WorkflowTemplate, WorkflowVersion

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    async with factory.begin() as session:
        product = CatalogProduct(name="Producto fabricable de prueba", product_type="sellable")
        design = WorkflowTemplate(name="Diseño", owner_user_id=actor_id)
        printing = WorkflowTemplate(name="Impresión", owner_user_id=actor_id)
        session.add_all([product, design, printing])
        await session.flush()
        first = WorkflowVersion(
            template_id=design.id, version=1, definition={}, created_by=actor_id
        )
        second = WorkflowVersion(
            template_id=printing.id, version=1, definition={}, created_by=actor_id
        )
        revised = WorkflowVersion(
            template_id=design.id, version=2, definition={}, created_by=actor_id
        )
        session.add_all([first, second, revised])
        await session.flush()
        path = f"/api/v1/catalog/products/{product.id}/production-pipeline"
        first_id, second_id, revised_id = map(str, (first.id, second.id, revised.id))
    empty = await client.get(path, headers=auth)
    assert empty.status_code == 200 and empty.json() is None
    invalid = await client.post(
        path, json={"workflow_version_ids": [first_id, revised_id]}, headers=auth
    )
    assert invalid.status_code == 422
    for version, ids in [(1, [first_id, second_id]), (2, [second_id, revised_id])]:
        saved = await client.post(path, json={"workflow_version_ids": ids}, headers=auth)
        assert saved.status_code == 201, saved.text
        assert saved.json()["version"] == version
        assert [step["workflow_version_id"] for step in saved.json()["processes"]] == ids
    previous = await client.get(f"{path}?version=1", headers=auth)
    assert [step["workflow_version_id"] for step in previous.json()["processes"]] == [
        first_id,
        second_id,
    ]
    assert (await client.get(path)).status_code == 401


async def test_variant_pipeline_inherits_and_overrides_processes_without_mutating_base(
    confirmation_http,
) -> None:
    from app.modules.catalog.models import CatalogProduct, CatalogVariant

    client, factory = confirmation_http
    auth, _ = await _owner(client, factory)
    async with factory.begin() as session:
        product = CatalogProduct(name="Tarjetas de prueba", product_type="sellable")
        other = CatalogProduct(name="Otro producto", product_type="sellable")
        session.add_all([product, other])
        await session.flush()
        plain = CatalogVariant(product_id=product.id, sku="TAR-44", name="4x4 sin acabado")
        holographic = CatalogVariant(product_id=product.id, sku="TAR-HOLO", name="4x4 holográfica")
        unrelated = CatalogVariant(product_id=other.id, sku="OTRO", name="Otra variante")
        session.add_all([plain, holographic, unrelated])
        await session.flush()
        path = f"/api/v1/catalog/products/{product.id}/production-pipeline"
        plain_path = f"{path}?variant_id={plain.id}"
        holo_path = f"{path}?variant_id={holographic.id}"
        foreign_path = f"{path}?variant_id={unrelated.id}"

    workflows = "/api/v1/workflow-templates"
    ids = []
    for name in ("Impresión", "Laminado"):
        template = await client.post(workflows, json={"name": name}, headers=auth)
        assert template.status_code == 201, template.text
        version = await client.post(
            f"{workflows}/{template.json()['id']}/versions",
            json={
                "steps": [
                    {"key": "preparar", "name": "Preparar"},
                    {"key": "acabado", "name": "Revisar acabado", "enabled_by_default": False},
                ],
                "transitions": [{"from_step": "preparar", "to_step": "acabado"}],
            },
            headers=auth,
        )
        assert version.status_code == 201, version.text
        ids.append(version.json()["id"])

    base = await client.post(path, json={"workflow_version_ids": ids}, headers=auth)
    assert base.status_code == 201
    inherited = (await client.get(plain_path, headers=auth)).json()
    assert inherited["inherited"] is True
    assert inherited["processes"][0]["steps"][1]["enabled"] is False

    processes = [
        {"workflow_version_id": ids[0], "step_overrides": {"acabado": True}},
        {"workflow_version_id": ids[1], "enabled": False},
    ]
    customized = await client.post(plain_path, json={"processes": processes}, headers=auth)
    assert customized.status_code == 201, customized.text
    snapshot = customized.json()
    assert snapshot["version"] == 1 and snapshot["inherited"] is False
    assert snapshot["processes"][0]["steps"][1]["enabled"] is True
    assert snapshot["processes"][1]["enabled"] is False
    assert (await client.get(plain_path, headers=auth)).json() == snapshot
    assert (await client.get(holo_path, headers=auth)).json() == inherited
    assert (await client.get(path, headers=auth)).json() == base.json()

    processes[1]["enabled"] = True
    newest = await client.post(plain_path, json={"processes": processes}, headers=auth)
    assert newest.status_code == 201 and newest.json()["version"] == 2
    assert (await client.get(f"{plain_path}&version=1", headers=auth)).json() == snapshot
    assert (await client.get(foreign_path, headers=auth)).status_code == 404
    assert (
        await client.post(foreign_path, json={"processes": processes}, headers=auth)
    ).status_code == 404
    processes[0]["step_overrides"] = {"inexistente": False}
    invalid = await client.post(plain_path, json={"processes": processes}, headers=auth)
    assert invalid.status_code == 422
    assert (await client.get(plain_path, headers=auth)).json() == newest.json()


async def test_confirmation_auth_and_does_not_run_in_production(confirmation_http) -> None:
    from app.core.config import Settings

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id)
    order_id, items = await _order(factory, actor_id, company, variants, ("1",))
    url = f"/api/v1/orders/{order_id}/confirm-stock"
    assert (
        await client.post(
            url, json=_payload(items, owner, location), headers={"Idempotency-Key": "no-auth"}
        )
    ).status_code == 401
    assert Settings(_env_file=None, environment="test").environment.value != "production"
    assert (
        await client.post(
            url,
            json=_payload(items, owner, location),
            headers={**auth, "Idempotency-Key": "auth-test"},
        )
    ).status_code == 503


def test_confirmation_test_only_opt_in_defaults_off_and_is_ignored_in_production(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The temporary functional bypass is opt-in and cannot activate in production."""
    from app.core.config import Settings

    monkeypatch.delenv("APP_TEST_STOCK_CONFIRMATION_ENABLED", raising=False)
    assert (
        getattr(
            Settings(_env_file=None, environment="test"), "test_stock_confirmation_enabled", False
        )
        is False
    )
    monkeypatch.setenv("APP_TEST_STOCK_CONFIRMATION_ENABLED", "true")
    test_settings = Settings(_env_file=None, environment="test")
    production_settings = Settings(
        _env_file=None,
        environment="production",
        database_url="postgresql+asyncpg://test:test@localhost/test",
        login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        trusted_hosts=["api.example.test"],
        test_stock_confirmation_enabled=True,
    )
    assert getattr(test_settings, "test_stock_confirmation_enabled", False) is True
    assert getattr(production_settings, "test_stock_confirmation_enabled", False) is True


async def test_production_http_gate_stays_503_even_with_test_flag(confirmation_http) -> None:
    from app.core.config import Environment, Settings
    from app.main import create_app

    _, factory = confirmation_http
    auth, actor_id = await _owner(confirmation_http[0], factory)
    company, owner, location, variants = await _catalog(factory, actor_id)
    order_id, items = await _order(factory, actor_id, company, variants, ("1",))
    database_url = os.environ["TEST_DATABASE_URL"]
    engine = create_async_engine(database_url)
    production_app = create_app(
        Settings(
            environment=Environment.production,
            database_url=database_url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
            trusted_hosts=["test"],
            test_stock_confirmation_enabled=True,
        )
    )
    production_app.state.engine, production_app.state.session_factory = engine, factory
    try:
        async with AsyncClient(
            transport=ASGITransport(app=production_app), base_url="http://test"
        ) as client:
            response = await client.post(
                f"/api/v1/orders/{order_id}/confirm-stock",
                json=_payload(items, owner, location),
                headers={**auth, "Idempotency-Key": "production-flag-on"},
            )
        assert response.status_code == 503, response.text
    finally:
        await engine.dispose()


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_competing_orders_lock_shared_stock_even_with_opposite_variant_order(
    confirmation_http,
) -> None:
    from app.modules.inventory.models import InventoryReservation

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(
        factory, actor_id, stock="5", prices=("3", "7")
    )
    first, first_items = await _order(factory, actor_id, company, variants, ("4", "4"))
    second, second_items = await _order(
        factory, actor_id, company, list(reversed(variants)), ("4", "4")
    )
    results = await asyncio.gather(
        client.post(
            f"/api/v1/orders/{first}/confirm-stock",
            json=_payload(first_items, owner, location),
            headers={**auth, "Idempotency-Key": "opposite-a"},
        ),
        client.post(
            f"/api/v1/orders/{second}/confirm-stock",
            json=_payload(second_items, owner, location),
            headers={**auth, "Idempotency-Key": "opposite-b"},
        ),
    )
    assert sorted(result.status_code for result in results) == [200, 409], [
        result.text for result in results
    ]
    async with factory() as session:
        reservations = (await session.scalars(select(InventoryReservation))).all()
        assert len(reservations) == 2
        assert all(reservation.quantity == Decimal("4") for reservation in reservations)
        for variant in variants:
            assert sum(
                (r.quantity for r in reservations if str(r.variant_id) == variant), Decimal(0)
            ) <= Decimal("5")


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_storefronts_compete_for_the_same_physical_stock(confirmation_http) -> None:
    from app.modules.catalog.models import ChannelPrice, ChannelProduct

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    wholesale, owner, location, variants = await _catalog(factory, actor_id, stock="5")
    retail, _, _, _ = await _catalog(factory, actor_id)
    scopes = (
        (wholesale, "supercupos_web", "25000"),
        (retail, "perfectwork_web", "38000"),
    )
    async with factory() as session:
        for company, channel, amount in scopes:
            scope = {
                "company_id": UUID(company),
                "variant_id": UUID(variants[0]),
                "channel": channel,
            }
            session.add(ChannelProduct(**scope, is_published=True))
            session.add(
                ChannelPrice(
                    **scope,
                    amount=Decimal(amount),
                    currency="COP",
                    valid_from=datetime.now(UTC) - timedelta(days=1),
                    changed_by=actor_id,
                )
            )
        await session.commit()

    orders = [
        await _order(factory, actor_id, company, variants, ("4",), channel=channel)
        for company, channel, _ in scopes
    ]
    results = await asyncio.gather(
        *(
            client.post(
                f"/api/v1/orders/{order}/confirm-stock",
                json=_payload(items, owner, location),
                headers={**auth, "Idempotency-Key": f"storefront-{order}"},
            )
            for order, items in orders
        )
    )
    assert sorted(result.status_code for result in results) == [200, 409], [
        result.text for result in results
    ]


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_repeated_lines_for_one_stock_identity_cannot_overreserve(confirmation_http) -> None:
    from app.modules.inventory.models import InventoryReservation

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id, stock="5")
    order_id, items = await _order(
        factory, actor_id, company, [variants[0], variants[0]], ("3", "3")
    )
    response = await client.post(
        f"/api/v1/orders/{order_id}/confirm-stock",
        json=_payload(items, owner, location),
        headers={**auth, "Idempotency-Key": "same-stock-lines"},
    )
    assert response.status_code == 409, response.text
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(InventoryReservation)) == 0


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_price_snapshots_multiple_valid_prices_replay_and_ambiguity(
    confirmation_http,
) -> None:
    from app.modules.catalog.models import ChannelPrice
    from app.modules.inventory.models import InventoryReservation, InventoryReservationEvent
    from app.modules.orders.models import OrderItem

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id, prices=("5.25", "8.50"))
    order_id, items = await _order(factory, actor_id, company, variants, ("2", "3"))
    url = f"/api/v1/orders/{order_id}/confirm-stock"
    first = await client.post(
        url,
        json=_payload(items, owner, location),
        headers={**auth, "Idempotency-Key": "snapshot-replay"},
    )
    assert first.status_code == 200, first.text
    async with factory() as session:
        for variant in variants:
            price = await session.scalar(
                select(ChannelPrice).where(ChannelPrice.variant_id == UUID(variant))
            )
            assert price is not None
            price.amount = Decimal("99.99")
        await session.commit()
    replay = await client.post(
        url,
        json=_payload(items, owner, location),
        headers={**auth, "Idempotency-Key": "snapshot-replay"},
    )
    assert replay.status_code == 200 and replay.json() == first.json()
    collision = await client.post(
        url,
        json={"allocations": list(reversed(_payload(items, owner, location)["allocations"]))},
        headers={**auth, "Idempotency-Key": "snapshot-replay"},
    )
    assert collision.status_code == 409
    async with factory() as session:
        saved = (
            await session.scalars(
                select(OrderItem).where(OrderItem.order_id == UUID(order_id)).order_by(OrderItem.id)
            )
        ).all()
        snapshots = {
            str(item.variant_id): (item.unit_price_snapshot, item.total_snapshot) for item in saved
        }
        assert snapshots == {
            variants[0]: (Decimal("5.25"), Decimal("10.50")),
            variants[1]: (Decimal("8.50"), Decimal("25.50")),
        }
        assert (
            await session.scalar(select(func.count()).select_from(InventoryReservationEvent)) == 2
        )
        assert await session.scalar(select(func.count()).select_from(InventoryReservation)) == 2

    issue = await client.post(
        "/api/v1/inventory/movements",
        json={
            "owner_party_id": owner,
            "variant_id": variants[0],
            "location_id": location,
            "movement_type": "issue",
            "quantity": "-9",
            "reason": "must respect confirmed stock reservation",
            "idempotency_key": "issue-against-confirmed-reservation",
        },
        headers=auth,
    )
    assert issue.status_code == 409, issue.text

    zero_company, zero_owner, zero_location, zero_variants = await _catalog(
        factory, actor_id, prices=("0",)
    )
    zero_order, zero_items = await _order(factory, actor_id, zero_company, zero_variants, ("1",))
    zero = await client.post(
        f"/api/v1/orders/{zero_order}/confirm-stock",
        json=_payload(zero_items, zero_owner, zero_location),
        headers={**auth, "Idempotency-Key": "zero-current-price"},
    )
    assert zero.status_code == 409

    ambiguous_company, ambiguous_owner, ambiguous_location, ambiguous_variants = await _catalog(
        factory, actor_id, duplicate_active_price=True
    )
    ambiguous_order, ambiguous_items = await _order(
        factory, actor_id, ambiguous_company, ambiguous_variants, ("1",)
    )
    ambiguous = await client.post(
        f"/api/v1/orders/{ambiguous_order}/confirm-stock",
        json=_payload(ambiguous_items, ambiguous_owner, ambiguous_location),
        headers={**auth, "Idempotency-Key": "overlapping-prices"},
    )
    assert ambiguous.status_code == 409


@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_confirmed_order_protects_migration_downgrade(confirmation_http) -> None:
    from alembic import command
    from alembic.config import Config

    from app.modules.orders.models import Order

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id)
    order_id, items = await _order(factory, actor_id, company, variants, ("1",))
    response = await client.post(
        f"/api/v1/orders/{order_id}/confirm-stock",
        json=_payload(items, owner, location),
        headers={**auth, "Idempotency-Key": "migration-down-protected"},
    )
    assert response.status_code == 200, response.text
    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", os.environ["TEST_DATABASE_URL"])
    with pytest.raises(Exception, match="Cannot downgrade 0021"):
        command.downgrade(config, "0020_inventory_reservations")
    command.upgrade(config, "head")
    async with factory() as session:
        order = await session.get(Order, UUID(order_id))
        assert order is not None and order.status == "confirmed"
