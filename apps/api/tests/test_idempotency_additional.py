"""Additional isolated PostgreSQL idempotency race and recovery coverage."""

from __future__ import annotations

import asyncio
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.db.models import Company, OperationAuditEvent, Party, Role, User, UserRole
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.identity.security import hash_password
from app.modules.orders.models import Order, OrderItem

# Reuse the established integration fixture and authentication helper, which
# enforce the dedicated TEST_DATABASE_URL=identity_test database guard.
from test_identity_http_integration import _owner_auth

pytest_plugins = ["test_identity_http_integration"]
pytestmark = pytest.mark.integration


async def _order_payload(
    factory: async_sessionmaker[AsyncSession],
) -> dict[str, str | list[dict[str, str]]]:
    async with factory() as session:
        party = Party(party_type="company", display_name=f"Idempotency {uuid4()}")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Idempotency {uuid4()}")
        product = CatalogProduct(name=f"Idempotency {uuid4()}", product_type="physical")
        session.add_all([company, product])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=f"idem-{uuid4()}", name="Variant")
        session.add(variant)
        await session.flush()
        session.add(
            ChannelProduct(
                variant_id=variant.id,
                company_id=company.id,
                channel="pos",
                is_published=True,
            )
        )
        await session.commit()
        return {
            "company_id": str(company.id),
            "channel": "pos",
            "items": [{"variant_id": str(variant.id), "quantity": "1"}],
        }


async def test_order_conflict_does_not_prevent_original_request_replay(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    payload = await _order_payload(factory)
    headers = {**auth, "Idempotency-Key": f"409-replay-{uuid4()}"}

    created = await client.post("/api/v1/orders", headers=headers, json=payload)
    assert created.status_code == 201
    conflict = await client.post(
        "/api/v1/orders",
        headers=headers,
        json={**payload, "items": [{**payload["items"][0], "quantity": "2"}]},
    )
    replay = await client.post("/api/v1/orders", headers=headers, json=payload)

    assert conflict.status_code == 409
    assert replay.status_code == 201
    assert replay.json() == created.json()
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 1


async def test_concurrent_order_key_used_by_different_actors_has_one_winner(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    first_auth = await _owner_auth(client, factory)
    second_email = f"second-owner-{uuid4()}@example.test"
    async with factory() as session:
        owner_role = await session.scalar(select(Role).where(Role.name == "owner"))
        assert owner_role is not None
        second_user = User(
            email=second_email, password_hash=hash_password("integration-test-password")
        )
        session.add(second_user)
        await session.flush()
        session.add(UserRole(user_id=second_user.id, role_id=owner_role.id, scope_type="global"))
        await session.commit()
    second_login = await client.post(
        "/api/v1/auth/login",
        json={"email": second_email, "password": "integration-test-password"},
    )
    assert second_login.status_code == 200
    second_auth = {"Authorization": f"Bearer {second_login.json()['access_token']}"}
    payload = await _order_payload(factory)
    key = f"actor-race-{uuid4()}"

    responses = await asyncio.gather(
        client.post("/api/v1/orders", headers={**first_auth, "Idempotency-Key": key}, json=payload),
        client.post(
            "/api/v1/orders", headers={**second_auth, "Idempotency-Key": key}, json=payload
        ),
    )

    assert sorted(response.status_code for response in responses) == [201, 409]
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 1


async def test_order_item_quantity_update_replays_and_audits_each_change(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    created = await client.post(
        "/api/v1/orders",
        headers={**auth, "Idempotency-Key": f"create-{uuid4()}"},
        json=await _order_payload(factory),
    )
    assert created.status_code == 201, created.text
    order = created.json()
    item_id = order["items"][0]["id"]
    path = f"/api/v1/orders/{order['id']}/items/{item_id}"
    key = f"quantity-{uuid4()}"
    headers = {**auth, "Idempotency-Key": key}

    updated = await client.patch(path, headers=headers, json={"quantity": "2.500000"})
    replay = await client.patch(path, headers=headers, json={"quantity": "2.500000"})
    conflict = await client.patch(path, headers=headers, json={"quantity": "3"})
    assert updated.status_code == 200, updated.text
    assert updated.json()["quantity"] == "2.500000"
    assert replay.json() == updated.json()
    assert conflict.status_code == 409
    async with factory() as session:
        assert (
            await session.scalar(select(OrderItem.quantity).where(OrderItem.id == item_id)) == 2.5
        )
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.quantity_updated",
                    OperationAuditEvent.resource_id == item_id,
                )
            )
            == 1
        )


async def test_order_item_quantity_update_race_serializes_different_keys(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    created = await client.post(
        "/api/v1/orders",
        headers={**auth, "Idempotency-Key": f"create-{uuid4()}"},
        json=await _order_payload(factory),
    )
    assert created.status_code == 201, created.text
    order = created.json()
    path = f"/api/v1/orders/{order['id']}/items/{order['items'][0]['id']}"
    responses = await asyncio.gather(
        *[
            client.patch(
                path,
                headers={**auth, "Idempotency-Key": f"race-{uuid4()}"},
                json={"quantity": str(quantity)},
            )
            for quantity in ("2", "3")
        ]
    )
    assert [response.status_code for response in responses] == [200, 200]
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.quantity_updated",
                    OperationAuditEvent.resource_id == order["items"][0]["id"],
                )
            )
            == 2
        )
