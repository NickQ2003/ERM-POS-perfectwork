"""HTTP integration coverage for the ``GET /orders`` date filters on PostgreSQL.

The date filters of ``GET /orders`` must reject time-zone-naive timestamps and
inverted ranges with ``422`` instead of failing with a server error, and they
must honour explicit UTC offsets when the range is valid.
"""

from __future__ import annotations

import hashlib
import json
import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import (
    Company,
    IdempotencyKey,
    OperationAuditEvent,
    Party,
    Role,
    User,
    UserRole,
)
from app.main import create_app
from app.modules.bom import models as _bom_models  # noqa: F401
from app.modules.catalog import models as _catalog_models  # noqa: F401
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.customers.models import Customer
from app.modules.identity.security import hash_password
from app.modules.inventory import models as _inventory_models  # noqa: F401
from app.modules.orders import models as _order_models  # noqa: F401
from app.modules.orders.models import Order, OrderItem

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
    client: AsyncClient,
    factory: async_sessionmaker[AsyncSession],
    *,
    replace_owner: bool = False,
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
        elif replace_owner:
            # Test a different actor without two simultaneous owner assignments.
            await session.execute(delete(UserRole).where(UserRole.role_id == role.id))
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


async def _seed_deletable_order(
    factory: async_sessionmaker[AsyncSession], owner_id: UUID, count: int = 2
) -> tuple[str, list[str]]:
    async with factory() as session:
        party = Party(party_type="company", display_name=f"Delete {uuid4()}")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Delete {uuid4()}")
        product = CatalogProduct(name=f"Product {uuid4()}", product_type="sellable")
        session.add_all([company, product])
        await session.flush()
        variants = [
            CatalogVariant(product_id=product.id, sku=str(uuid4()), name="Variant")
            for _ in range(count)
        ]
        session.add_all(variants)
        await session.flush()
        session.add_all(
            [
                ChannelProduct(
                    variant_id=v.id, company_id=company.id, channel="pos", is_published=True
                )
                for v in variants
            ]
        )
        order = Order(company_id=company.id, channel="pos", status="draft", created_by=owner_id)
        session.add(order)
        await session.flush()
        items = [OrderItem(order_id=order.id, variant_id=v.id, quantity=1) for v in variants]
        session.add_all(items)
        await session.commit()
        return str(order.id), [str(item.id) for item in items]


async def test_delete_order_line_authorization_replay_conflicts_and_last_line(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    order_id, item_ids = await _seed_deletable_order(factory, owner_id)
    url = f"/api/v1/orders/{order_id}/items/{item_ids[0]}"
    assert (
        await client.delete(url, headers={"Idempotency-Key": "missing-auth"})
    ).status_code == 401

    async with factory() as session:
        staff = User(email=f"staff-{uuid4()}@example.test", password_hash=hash_password(PASSWORD))
        session.add(staff)
        await session.commit()
    login = await client.post(
        "/api/v1/auth/login", json={"email": staff.email, "password": PASSWORD}
    )
    assert login.status_code == 200
    staff_auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert (
        await client.delete(url, headers={**staff_auth, "Idempotency-Key": "forbidden"})
    ).status_code == 403

    headers = {**auth, "Idempotency-Key": "delete-one"}
    assert (await client.delete(url, headers=headers)).status_code == 204
    assert (await client.delete(url, headers=headers)).status_code == 204
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.deleted",
                    OperationAuditEvent.resource_id == UUID(item_ids[0]),
                )
            )
            == 1
        )
        assert await session.scalar(text("SELECT count(*) FROM inventory_movements")) == 0
        assert await session.scalar(text("SELECT count(*) FROM cash_sessions")) == 0
    same_key_other_op = await client.delete(
        f"/api/v1/orders/{order_id}/items/{item_ids[1]}",
        headers={**auth, "Idempotency-Key": "delete-one"},
    )
    assert same_key_other_op.status_code == 409
    last = await client.delete(
        f"/api/v1/orders/{order_id}/items/{item_ids[1]}",
        headers={**auth, "Idempotency-Key": "delete-last"},
    )
    assert last.status_code == 409
    other_auth, _ = await _owner_auth(client, factory, replace_owner=True)
    same_key_other_actor = await client.delete(
        url,
        headers={**other_auth, "Idempotency-Key": "delete-one"},
    )
    assert same_key_other_actor.status_code == 409


async def test_concurrent_deletes_and_audit_failure_retry_are_transactional(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    import asyncio

    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    order_id, item_ids = await _seed_deletable_order(factory, owner_id, 2)
    responses = await asyncio.gather(
        *[
            client.delete(
                f"/api/v1/orders/{order_id}/items/{item_id}",
                headers={**auth, "Idempotency-Key": f"concurrent-{item_id}"},
            )
            for item_id in item_ids[:2]
        ]
    )
    assert sorted(response.status_code for response in responses) == [204, 409]
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(OrderItem)) == 1
    audit_order, audit_items = await _seed_deletable_order(factory, owner_id, 3)
    async with factory() as session:
        await session.execute(
            text(
                "CREATE FUNCTION reject_delete_audit() RETURNS trigger LANGUAGE plpgsql AS $$ "
                "BEGIN IF NEW.action = 'order_item.deleted' THEN "
                "RAISE EXCEPTION 'audit unavailable'; "
                "END IF; RETURN NEW; END $$"
            )
        )
        await session.execute(
            text(
                "CREATE TRIGGER reject_delete_audit BEFORE INSERT ON operation_audit_events "
                "FOR EACH ROW EXECUTE FUNCTION reject_delete_audit()"
            )
        )
        await session.commit()
    url = f"/api/v1/orders/{audit_order}/items/{audit_items[0]}"
    headers = {**auth, "Idempotency-Key": "audit-retry"}
    with pytest.raises(DBAPIError):
        await client.delete(url, headers=headers)
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count()).select_from(OrderItem).where(OrderItem.order_id == audit_order)
            )
            == 3
        )
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.deleted",
                    OperationAuditEvent.resource_id == UUID(audit_items[0]),
                )
            )
            == 0
        )
        assert await session.scalar(text("SELECT count(*) FROM inventory_movements")) == 0
        assert await session.scalar(text("SELECT count(*) FROM cash_sessions")) == 0
        await session.execute(text("DROP TRIGGER reject_delete_audit ON operation_audit_events"))
        await session.execute(text("DROP FUNCTION reject_delete_audit()"))
        await session.commit()
    # Retry with the same key succeeds: failed transaction did not persist the key or delete.
    retried = await client.delete(url, headers=headers)
    assert retried.status_code == 204, retried.text
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.deleted",
                    OperationAuditEvent.resource_id == UUID(audit_items[0]),
                )
            )
            == 1
        )


async def test_create_order_optional_customer_privacy_validation_and_idempotency(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = orders_http
    auth, owner_id = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name=f"Order customer {uuid4()}")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Order customer {uuid4()}")
        product = CatalogProduct(name=f"Order product {uuid4()}", product_type="sellable")
        customer = Customer(name="Private customer name")
        deleted_customer = Customer(name="Deleted customer", deleted_at=datetime.now(UTC))
        session.add_all([company, product, customer, deleted_customer])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=str(uuid4()), name="Variant")
        session.add(variant)
        await session.flush()
        session.add(
            ChannelProduct(
                variant_id=variant.id, company_id=company.id, channel="pos", is_published=True
            )
        )
        await session.commit()
        company_id, variant_id = str(company.id), str(variant.id)
        customer_id, deleted_customer_id = str(customer.id), str(deleted_customer.id)

    url = "/api/v1/orders"
    base = {
        "company_id": company_id,
        "channel": "pos",
        "items": [{"variant_id": variant_id, "quantity": "1"}],
    }
    legacy = await client.post(url, json=base, headers={**auth, "Idempotency-Key": "legacy-order"})
    assert legacy.status_code == 201, legacy.text
    assert legacy.json()["customer_id"] is None

    # Model a completed key/response created before migration 0019.
    async with factory() as session:
        legacy_key = await session.scalar(
            select(IdempotencyKey).where(
                IdempotencyKey.scope == "orders:create",
                IdempotencyKey.idempotency_key == "legacy-order",
            )
        )
        assert legacy_key is not None and legacy_key.response_body is not None
        old_request = json.dumps(
            {"actor_id": str(owner_id), "payload": base},
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=True,
        )
        assert (
            legacy_key.request_fingerprint
            == hashlib.sha256(old_request.encode("utf-8")).hexdigest()
        )
        legacy_key.response_body.pop("customer_id", None)
        customer = await session.get(Customer, UUID(customer_id))
        assert customer is not None
        customer.deleted_at = datetime.now(UTC)
        publication = await session.scalar(
            select(ChannelProduct).where(ChannelProduct.variant_id == UUID(variant_id))
        )
        assert publication is not None
        publication.is_published = False
        await session.commit()
    legacy_replay = await client.post(
        url, json=base, headers={**auth, "Idempotency-Key": "legacy-order"}
    )
    assert legacy_replay.status_code == 201, legacy_replay.text
    assert legacy_replay.json()["customer_id"] is None
    assert legacy_replay.json()["id"] == legacy.json()["id"]

    async with factory() as session:
        customer = await session.get(Customer, UUID(customer_id))
        publication = await session.scalar(
            select(ChannelProduct).where(ChannelProduct.variant_id == UUID(variant_id))
        )
        assert customer is not None and publication is not None
        customer.deleted_at = None
        publication.is_published = True
        await session.commit()

    headers = {**auth, "Idempotency-Key": "customer-order"}
    payload = {**base, "customer_id": customer_id}
    created = await client.post(url, json=payload, headers=headers)
    assert created.status_code == 201, created.text
    assert created.json()["customer_id"] == customer_id
    assert "Private customer name" not in created.text
    replay = await client.post(url, json=payload, headers=headers)
    assert replay.status_code == 201
    assert replay.json() == created.json()
    # A completed replay must not revalidate mutable customer/publication state.
    async with factory() as session:
        customer = await session.get(Customer, UUID(customer_id))
        assert customer is not None
        customer.deleted_at = datetime.now(UTC)
        publication = await session.scalar(
            select(ChannelProduct).where(ChannelProduct.variant_id == UUID(variant_id))
        )
        assert publication is not None
        publication.is_published = False
        await session.commit()
    after_state_change = await client.post(url, json=payload, headers=headers)
    assert after_state_change.status_code == 201, after_state_change.text
    assert after_state_change.json() == created.json()
    mismatch = await client.post(url, json=base, headers=headers)
    assert mismatch.status_code == 409
    for invalid_customer_id in (str(uuid4()), deleted_customer_id):
        rejected = await client.post(
            url,
            json={**base, "customer_id": invalid_customer_id},
            headers={**auth, "Idempotency-Key": f"invalid-{invalid_customer_id}"},
        )
        assert rejected.status_code == 422, rejected.text
    other_auth, _ = await _owner_auth(client, factory, replace_owner=True)
    other_actor_retry = await client.post(
        url, json=payload, headers={**other_auth, "Idempotency-Key": "customer-order"}
    )
    assert other_actor_retry.status_code == 409

    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 2
        assert created.json()["created_by"] == str(owner_id)


async def test_create_order_serializes_with_customer_soft_delete(
    orders_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    import asyncio

    client, factory = orders_http
    auth, _ = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name=f"Race {uuid4()}")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Race {uuid4()}")
        product = CatalogProduct(name=f"Race {uuid4()}", product_type="sellable")
        customer = Customer(name="Race customer")
        session.add_all([company, product, customer])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=str(uuid4()), name="Race variant")
        session.add(variant)
        await session.flush()
        session.add(
            ChannelProduct(
                variant_id=variant.id, company_id=company.id, channel="pos", is_published=True
            )
        )
        await session.commit()
        customer_id, company_id, variant_id = customer.id, company.id, variant.id

    async with factory() as blocker:
        await blocker.execute(select(Customer).where(Customer.id == customer_id).with_for_update())
        deletion = asyncio.create_task(
            client.delete(f"/api/v1/customers/{customer_id}", headers=auth)
        )
        for _ in range(200):
            async with factory() as observer:
                waiting = await observer.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() "
                        "AND wait_event_type = 'Lock' AND query ILIKE '%customers.deleted_at%'"
                    )
                )
            if waiting:
                break
            await asyncio.sleep(0.01)
        else:
            deletion.cancel()
            pytest.fail("DELETE did not queue on the customer row lock")

        creation = asyncio.create_task(
            client.post(
                "/api/v1/orders",
                json={
                    "company_id": str(company_id),
                    "customer_id": str(customer_id),
                    "channel": "pos",
                    "items": [{"variant_id": str(variant_id), "quantity": "1"}],
                },
                headers={**auth, "Idempotency-Key": "customer-delete-race"},
            )
        )
        try:
            for _ in range(200):
                async with factory() as observer:
                    waiting = await observer.scalar(
                        text(
                            "SELECT count(*) FROM pg_stat_activity "
                            "WHERE datname = current_database() "
                            "AND wait_event_type = 'Lock' AND query ILIKE '%FROM customers%'"
                        )
                    )
                if waiting:
                    break
                await asyncio.sleep(0.01)
            else:
                pytest.fail("order creation did not queue on the customer row lock")
        finally:
            await blocker.rollback()

        deleted, created = await deletion, await creation

    assert deleted.status_code == 204, deleted.text
    assert created.status_code == 422, created.text
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 0
