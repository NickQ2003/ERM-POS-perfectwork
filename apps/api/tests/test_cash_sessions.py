"""PostgreSQL integration tests for declared cash sessions."""

from __future__ import annotations

import asyncio
import os
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db.models import (
    AuthSession,
    Company,
    IdempotencyKey,
    OperationAuditEvent,
    Party,
    Permission,
    PosAssignment,
    PosSession,
    PosSite,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.main import create_app
from app.modules.cash.idempotency import CashIdempotencyRecord
from app.modules.cash.models import CashSession
from app.modules.cash.pos_models import PosCashSession
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.identity.security import hash_password
from app.modules.orders.models import Order, OrderItem

pytestmark = pytest.mark.integration


async def _fail_audit_inserts(factory) -> None:
    async with factory.kw["bind"].begin() as connection:
        await connection.execute(
            text("""
                CREATE FUNCTION reject_operation_audit_insert() RETURNS trigger AS $$
                BEGIN
                    RAISE EXCEPTION 'injected audit insert failure';
                END;
                $$ LANGUAGE plpgsql
            """)
        )
        await connection.execute(
            text("""
                CREATE TRIGGER reject_operation_audit_insert
                BEFORE INSERT ON operation_audit_events
                FOR EACH ROW EXECUTE FUNCTION reject_operation_audit_insert()
            """)
        )


async def _allow_audit_inserts(factory) -> None:
    async with factory.kw["bind"].begin() as connection:
        await connection.execute(
            text("DROP TRIGGER IF EXISTS reject_operation_audit_insert ON operation_audit_events")
        )
        await connection.execute(text("DROP FUNCTION IF EXISTS reject_operation_audit_insert()"))


@pytest.fixture
async def cash_api():
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Cash-session integration test requires dedicated 'identity_test'")

    from alembic import command
    from alembic.config import Config

    config = Config("alembic.ini")
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=database_url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
            pos_cash_enabled=True,
        )
    )
    app.state.engine = engine
    app.state.session_factory = factory

    suffix = uuid4().hex
    user_id, company_id, party_id = uuid4(), uuid4(), uuid4()
    email = f"cash-{suffix}@example.test"
    async with factory() as db:
        db.add(Party(id=party_id, party_type="company", display_name=f"Cash {suffix}"))
        await db.flush()
        db.add(Company(id=company_id, party_id=party_id, name=f"Cash {suffix}"))
        role = await db.scalar(select(Role).where(Role.name == "owner"))
        if role is None:
            role = Role(name="owner", is_system=True)
            db.add(role)
            await db.flush()
        if not role.is_system:
            pytest.fail("Dedicated test database has a non-system owner role")
        db.add_all(
            [
                User(
                    id=user_id,
                    email=email,
                    password_hash=hash_password("integration-test-password"),
                ),
                UserRole(user_id=user_id, role_id=role.id, scope_type="global"),
            ]
        )
        await db.commit()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:

        async def add_idempotency_key(request) -> None:
            if request.method == "POST" and (
                request.url.path.endswith("/cash/sessions") or "/cash/sessions/" in request.url.path
            ):
                request.headers.setdefault("Idempotency-Key", str(uuid4()))

        client.event_hooks["request"].append(add_idempotency_key)
        try:
            login = await client.post(
                "/api/v1/auth/login",
                json={
                    "email": email,
                    "password": "integration-test-password",
                },
            )
            assert login.status_code == 200
            client.headers["Authorization"] = f"Bearer {login.json()['access_token']}"
            yield client, factory, company_id, user_id, party_id
        finally:
            async with factory() as db:
                await db.execute(
                    CashSession.__table__.delete().where(CashSession.company_id == company_id)
                )
                site_ids = select(PosSite.id).where(PosSite.company_id == company_id)
                await db.execute(
                    PosCashSession.__table__.delete().where(PosCashSession.site_id.in_(site_ids))
                )
                await db.execute(
                    PosAssignment.__table__.delete().where(PosAssignment.site_id.in_(site_ids))
                )
                await db.execute(
                    PosSession.__table__.delete().where(PosSession.site_id.in_(site_ids))
                )
                await db.execute(PosSite.__table__.delete().where(PosSite.company_id == company_id))
                await db.execute(UserRole.__table__.delete().where(UserRole.user_id == user_id))
                await db.execute(
                    AuthSession.__table__.delete().where(AuthSession.user_id == user_id)
                )
                await db.execute(User.__table__.delete().where(User.id == user_id))
                await db.execute(Company.__table__.delete().where(Company.id == company_id))
                await db.execute(Party.__table__.delete().where(Party.id == party_id))
                await db.commit()
            await engine.dispose()


async def test_open_and_close_preserve_declared_decimal_timestamps_and_actor(cash_api) -> None:
    client, factory, company_id, user_id, _ = cash_api
    opened = await client.post(
        "/api/v1/cash/sessions",
        json={
            "company_id": str(company_id),
            "opening_amount": "1234.50",
        },
    )
    assert opened.status_code == 201
    data = opened.json()
    assert data["opening_amount"] == "1234.50"
    assert data["opened_by"] == str(user_id)
    assert data["opened_at"]

    closed = await client.post(
        f"/api/v1/cash/sessions/{data['id']}/close",
        json={
            "closing_amount": "1200.25",
        },
    )
    assert closed.status_code == 200
    result = closed.json()
    assert result["status"] == "closed"
    assert result["closing_amount"] == "1200.25"
    assert result["closed_by"] == str(user_id)
    assert result["closed_at"]
    # The difference is retained only as two declarations; no reconciliation is inferred.
    async with factory() as db:
        persisted = await db.get(CashSession, data["id"])
        assert persisted is not None
        assert persisted.opening_amount == Decimal("1234.50")
        assert persisted.closing_amount == Decimal("1200.25")
        events = list(
            await db.scalars(
                select(OperationAuditEvent)
                .where(OperationAuditEvent.resource_id == UUID(data["id"]))
                .order_by(OperationAuditEvent.action)
            )
        )
        assert [event.action for event in events] == ["cash_session.closed", "cash_session.opened"]
        assert all(event.actor_id == user_id and event.company_id == company_id for event in events)
        assert all(event.occurred_at.tzinfo is not None for event in events)


async def test_open_requires_key_and_replays_same_response(cash_api) -> None:
    client, factory, company_id, _, _ = cash_api
    payload = {"company_id": str(company_id), "opening_amount": "1234.50"}
    hook = client.event_hooks["request"].pop()
    try:
        assert (await client.post("/api/v1/cash/sessions", json=payload)).status_code == 422
    finally:
        client.event_hooks["request"].append(hook)
    headers = {"Idempotency-Key": "open-cash-1"}
    first = await client.post("/api/v1/cash/sessions", json=payload, headers=headers)
    replay = await client.post("/api/v1/cash/sessions", json=payload, headers=headers)
    assert first.status_code == replay.status_code == 201
    assert first.content == replay.content
    async with factory() as db:
        assert (
            await db.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(OperationAuditEvent.resource_id == UUID(first.json()["id"]))
            )
            == 1
        )


async def test_audit_insert_rolls_back_and_row_mutation_is_rejected(cash_api) -> None:
    _, factory, company_id, user_id, _ = cash_api
    resource_id = uuid4()
    async with factory() as db:
        db.add(
            OperationAuditEvent(
                action="test.rollback",
                actor_id=user_id,
                resource_type="cash_session",
                resource_id=resource_id,
                company_id=company_id,
            )
        )
        await db.flush()
        await db.rollback()
    async with factory() as db:
        assert await db.get(OperationAuditEvent, resource_id) is None
        event_id = uuid4()
        event = OperationAuditEvent(
            id=event_id,
            action="test.trigger",
            actor_id=user_id,
            resource_type="cash_session",
            resource_id=resource_id,
            company_id=company_id,
        )
        db.add(event)
        await db.commit()
        with pytest.raises(Exception, match="append-only"):
            await db.execute(
                text("UPDATE operation_audit_events SET action = 'tampered' WHERE id = :id"),
                {"id": event_id},
            )
        await db.rollback()
        with pytest.raises(Exception, match="append-only"):
            await db.execute(
                text("DELETE FROM operation_audit_events WHERE id = :id"),
                {"id": event_id},
            )
        await db.rollback()


async def test_audit_failure_rolls_back_open_and_releases_idempotency_key(cash_api) -> None:
    client, factory, company_id, _, _ = cash_api
    payload = {"company_id": str(company_id), "opening_amount": "31.25"}
    headers = {"Idempotency-Key": f"audit-open-{uuid4()}"}
    await _fail_audit_inserts(factory)
    try:
        with pytest.raises(Exception, match="injected audit insert failure"):
            await client.post("/api/v1/cash/sessions", json=payload, headers=headers)
    finally:
        await _allow_audit_inserts(factory)

    async with factory() as db:
        open_count = await db.scalar(
            select(func.count())
            .select_from(CashSession)
            .where(CashSession.company_id == company_id)
        )
        assert open_count == 0
        assert (
            await db.scalar(
                select(func.count())
                .select_from(CashIdempotencyRecord)
                .where(CashIdempotencyRecord.key == headers["Idempotency-Key"])
            )
            == 0
        )

    retry = await client.post("/api/v1/cash/sessions", json=payload, headers=headers)
    assert retry.status_code == 201
    assert retry.json()["opening_amount"] == "31.25"


async def test_audit_failure_rolls_back_close_and_releases_idempotency_key(cash_api) -> None:
    client, factory, company_id, _, _ = cash_api
    opened = await client.post(
        "/api/v1/cash/sessions",
        json={"company_id": str(company_id), "opening_amount": "31.25"},
    )
    assert opened.status_code == 201
    key = f"audit-close-{uuid4()}"
    close_path = f"/api/v1/cash/sessions/{opened.json()['id']}/close"
    await _fail_audit_inserts(factory)
    try:
        with pytest.raises(Exception, match="injected audit insert failure"):
            await client.post(
                close_path,
                json={"closing_amount": "29.00"},
                headers={"Idempotency-Key": key},
            )
    finally:
        await _allow_audit_inserts(factory)

    async with factory() as db:
        persisted = await db.get(CashSession, opened.json()["id"])
        assert persisted is not None
        assert persisted.status == "open"
        assert persisted.closing_amount is None
        assert (
            await db.scalar(
                select(func.count())
                .select_from(CashIdempotencyRecord)
                .where(CashIdempotencyRecord.key == key)
            )
            == 0
        )

    retry = await client.post(
        close_path, json={"closing_amount": "29.00"}, headers={"Idempotency-Key": key}
    )
    assert retry.status_code == 200
    assert retry.json()["status"] == "closed"
    assert retry.json()["closing_amount"] == "29.00"


async def test_audit_failure_rolls_back_draft_and_releases_idempotency_key(cash_api) -> None:
    client, factory, company_id, user_id, _ = cash_api
    product_id, variant_id, publication_id = uuid4(), uuid4(), uuid4()
    async with factory() as db:
        db.add(CatalogProduct(id=product_id, name="Audit test", product_type="sellable"))
        await db.flush()
        db.add(
            CatalogVariant(id=variant_id, product_id=product_id, sku=f"audit-{uuid4()}", name="One")
        )
        db.add(
            ChannelProduct(
                id=publication_id,
                variant_id=variant_id,
                company_id=company_id,
                channel="pos",
                is_published=True,
            )
        )
        await db.commit()

    payload = {
        "company_id": str(company_id),
        "channel": "pos",
        "items": [{"variant_id": str(variant_id), "quantity": "2"}],
    }
    key = f"audit-draft-{uuid4()}"
    headers = {"Idempotency-Key": key}
    await _fail_audit_inserts(factory)
    try:
        with pytest.raises(Exception, match="injected audit insert failure"):
            await client.post("/api/v1/orders", json=payload, headers=headers)
    finally:
        await _allow_audit_inserts(factory)

    async with factory() as db:
        order_count = await db.scalar(
            select(func.count()).select_from(Order).where(Order.company_id == company_id)
        )
        assert order_count == 0
        assert (
            await db.scalar(
                select(func.count())
                .select_from(OrderItem)
                .join(Order, Order.id == OrderItem.order_id)
                .where(Order.company_id == company_id)
            )
            == 0
        )
        assert (
            await db.scalar(
                select(func.count())
                .select_from(IdempotencyKey)
                .where(
                    IdempotencyKey.scope == "orders:create", IdempotencyKey.idempotency_key == key
                )
            )
            == 0
        )

    retry = await client.post("/api/v1/orders", json=payload, headers=headers)
    assert retry.status_code == 201
    assert retry.json()["status"] == "draft"
    async with factory() as db:
        order = await db.get(Order, retry.json()["id"])
        assert order is not None and order.created_by == user_id and order.status == "draft"
        item_count = await db.scalar(
            select(func.count()).select_from(OrderItem).where(OrderItem.order_id == order.id)
        )
        assert item_count == 1
        await db.execute(OrderItem.__table__.delete().where(OrderItem.order_id == order.id))
        await db.execute(Order.__table__.delete().where(Order.id == order.id))
        await db.execute(
            IdempotencyKey.__table__.delete().where(IdempotencyKey.idempotency_key == key)
        )
        await db.execute(
            ChannelProduct.__table__.delete().where(ChannelProduct.id == publication_id)
        )
        await db.execute(CatalogVariant.__table__.delete().where(CatalogVariant.id == variant_id))
        await db.execute(CatalogProduct.__table__.delete().where(CatalogProduct.id == product_id))
        await db.commit()


async def test_idempotency_key_conflicts_on_payload_actor_or_operation_change(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    key = {"Idempotency-Key": "cash-conflict-1"}
    original = {"company_id": str(company_id), "opening_amount": "1"}
    first = await client.post("/api/v1/cash/sessions", json=original, headers=key)
    assert first.status_code == 201
    changed = {"company_id": str(company_id), "opening_amount": "2"}
    second = await client.post("/api/v1/cash/sessions", json=changed, headers=key)
    assert second.status_code == 409


async def test_concurrent_open_with_same_key_replays_committed_response(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    headers = {"Idempotency-Key": "concurrent-cash-open"}
    payload = {"company_id": str(company_id), "opening_amount": "5.00"}
    first, second = await asyncio.gather(
        client.post("/api/v1/cash/sessions", json=payload, headers=headers),
        client.post("/api/v1/cash/sessions", json=payload, headers=headers),
    )
    assert first.status_code == second.status_code == 201
    assert first.content == second.content


async def test_close_replays_exact_response(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    opened = await client.post(
        "/api/v1/cash/sessions",
        json={"company_id": str(company_id), "opening_amount": "5.00"},
    )
    path = f"/api/v1/cash/sessions/{opened.json()['id']}/close"
    headers = {"Idempotency-Key": "cash-close-replay"}
    first = await client.post(path, json={"closing_amount": "4.00"}, headers=headers)
    replay = await client.post(path, json={"closing_amount": "4.00"}, headers=headers)
    assert first.status_code == replay.status_code == 200
    assert first.content == replay.content


async def test_open_serializes_concurrent_requests_and_rejects_missing_company(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    missing = await client.post(
        "/api/v1/cash/sessions",
        json={
            "company_id": str(uuid4()),
            "opening_amount": "0",
        },
    )
    assert missing.status_code == 404
    payload = {"company_id": str(company_id), "opening_amount": "0"}
    responses = await asyncio.gather(
        client.post("/api/v1/cash/sessions", json=payload),
        client.post("/api/v1/cash/sessions", json=payload),
    )
    assert sorted(response.status_code for response in responses) == [201, 409]


async def test_closed_session_cannot_be_closed_twice(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    opened = await client.post(
        "/api/v1/cash/sessions",
        json={
            "company_id": str(company_id),
            "opening_amount": "0",
        },
    )
    assert opened.status_code == 201
    path = f"/api/v1/cash/sessions/{opened.json()['id']}/close"
    assert (await client.post(path, json={"closing_amount": "0"})).status_code == 200
    assert (await client.post(path, json={"closing_amount": "1"})).status_code == 409


async def test_list_sessions_filters_company_and_status_with_pagination(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    other_party_id, other_company_id = uuid4(), uuid4()
    async with cash_api[1]() as db:
        db.add(Party(id=other_party_id, party_type="company", display_name="Other"))
        await db.flush()
        db.add(Company(id=other_company_id, party_id=other_party_id, name="Other"))
        await db.commit()
    try:
        created = []
        for amount in (10, 20, 30):
            opened = await client.post(
                "/api/v1/cash/sessions",
                json={"company_id": str(company_id), "opening_amount": str(amount)},
            )
            assert opened.status_code == 201
            created.append(opened)
            closed = await client.post(
                f"/api/v1/cash/sessions/{opened.json()['id']}/close",
                json={"closing_amount": str(amount)},
            )
            assert closed.status_code == 200
        other = await client.post(
            "/api/v1/cash/sessions",
            json={"company_id": str(other_company_id), "opening_amount": "40"},
        )
        assert other.status_code == 201
        page = await client.get(
            "/api/v1/cash/sessions",
            params={"company_id": str(company_id), "limit": 1, "offset": 1},
        )
        assert page.status_code == 200
        assert page.json()["total"] == 3
        assert len(page.json()["items"]) == 1
        page_id = page.json()["items"][0]["id"]
        assert page_id in {response.json()["id"] for response in created}
        filtered = await client.get(
            "/api/v1/cash/sessions",
            params={"company_id": str(company_id), "status": "closed"},
        )
        assert filtered.status_code == 200
        assert filtered.json()["total"] == 3
        assert all(item["company_id"] == str(company_id) for item in page.json()["items"])
    finally:
        async with cash_api[1]() as db:
            await db.execute(
                CashSession.__table__.delete().where(CashSession.company_id == other_company_id)
            )
            await db.execute(Company.__table__.delete().where(Company.id == other_company_id))
            await db.execute(Party.__table__.delete().where(Party.id == other_party_id))
            await db.commit()


async def test_list_sessions_requires_global_system_owner(cash_api) -> None:
    client, factory, company_id, user_id, _ = cash_api
    opened = await client.post(
        "/api/v1/cash/sessions",
        json={"company_id": str(company_id), "opening_amount": "0"},
    )
    assert opened.status_code == 201
    async with factory() as db:
        assignment = await db.scalar(select(UserRole).where(UserRole.user_id == user_id))
        assert assignment is not None
        assignment.scope_type = "company"
        assignment.scope_id = str(company_id)
        await db.commit()
    response = await client.get("/api/v1/cash/sessions", params={"company_id": str(company_id)})
    assert response.status_code == 403
    assert (
        await client.post(
            "/api/v1/cash/sessions",
            json={"company_id": str(company_id), "opening_amount": "1"},
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/v1/cash/sessions/{opened.json()['id']}/close",
            json={"closing_amount": "0"},
        )
    ).status_code == 403


async def test_company_cash_reader_can_only_list_its_company(cash_api) -> None:
    owner_client, factory, company_a, _, _ = cash_api
    party_b, company_b = uuid4(), uuid4()
    reader = User(
        email=f"cash-reader-{uuid4()}@example.test",
        password_hash=hash_password("integration-test-password"),
    )
    role = Role(name=f"cash-reader-{uuid4().hex}", is_system=False)
    permission = Permission(resource="cash", action="read")
    async with factory() as db:
        db.add(Party(id=party_b, party_type="company", display_name="Cash B"))
        await db.flush()
        db.add(Company(id=company_b, party_id=party_b, name="Cash B"))
        db.add_all([reader, role, permission])
        await db.flush()
        db.add_all(
            [
                UserRole(
                    user_id=reader.id,
                    role_id=role.id,
                    scope_type="company",
                    scope_id=str(company_a),
                ),
                RolePermission(role_id=role.id, permission_id=permission.id, scope_type="company"),
            ]
        )
        await db.commit()
        reader_email = reader.email

    try:
        session_a = await owner_client.post(
            "/api/v1/cash/sessions", json={"company_id": str(company_a), "opening_amount": "10"}
        )
        session_b = await owner_client.post(
            "/api/v1/cash/sessions", json={"company_id": str(company_b), "opening_amount": "20"}
        )
        assert session_a.status_code == session_b.status_code == 201
        login = await owner_client.post(
            "/api/v1/auth/login",
            json={"email": reader_email, "password": "integration-test-password"},
        )
        assert login.status_code == 200
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
        response_a = await owner_client.get(
            "/api/v1/cash/sessions", params={"company_id": str(company_a)}, headers=headers
        )
        assert response_a.status_code == 200
        assert response_a.json()["total"] == 1
        assert response_a.json()["items"][0]["company_id"] == str(company_a)
        response_b = await owner_client.get(
            "/api/v1/cash/sessions", params={"company_id": str(company_b)}, headers=headers
        )
        assert response_b.status_code == 403
    finally:
        async with factory() as db:
            await db.execute(
                CashSession.__table__.delete().where(CashSession.company_id == company_b)
            )
            await db.execute(UserRole.__table__.delete().where(UserRole.user_id == reader.id))
            await db.execute(AuthSession.__table__.delete().where(AuthSession.user_id == reader.id))
            await db.execute(User.__table__.delete().where(User.id == reader.id))
            await db.execute(
                RolePermission.__table__.delete().where(RolePermission.role_id == role.id)
            )
            await db.execute(Role.__table__.delete().where(Role.id == role.id))
            await db.execute(Permission.__table__.delete().where(Permission.id == permission.id))
            await db.execute(Company.__table__.delete().where(Company.id == company_b))
            await db.execute(Party.__table__.delete().where(Party.id == party_b))
            await db.commit()


async def test_list_sessions_allows_global_system_owner_and_rejects_anonymous(cash_api) -> None:
    client, _, company_id, _, _ = cash_api
    owner_response = await client.get(
        "/api/v1/cash/sessions", params={"company_id": str(company_id)}
    )
    assert owner_response.status_code == 200
    authorization = client.headers.pop("Authorization")
    try:
        response = await client.get("/api/v1/cash/sessions", params={"company_id": str(company_id)})
        assert response.status_code == 401
    finally:
        client.headers["Authorization"] = authorization


async def test_operation_audit_is_global_owner_only_filtered_and_stably_paginated(cash_api) -> None:
    client, factory, company_id, actor_id, _ = cash_api
    other_company_id, other_actor_id = uuid4(), uuid4()
    records = [
        OperationAuditEvent(
            action="test.action",
            actor_id=actor_id,
            resource_type="cash_session",
            resource_id=uuid4(),
            company_id=company_id,
        )
        for _ in range(3)
    ]
    records.append(
        OperationAuditEvent(
            action="other.action",
            actor_id=other_actor_id,
            resource_type="cash_session",
            resource_id=uuid4(),
            company_id=other_company_id,
        )
    )
    async with factory() as db:
        db.add_all(records)
        await db.commit()

    path = "/api/v1/audit/operations"
    try:
        filtered = await client.get(
            path,
            params={
                "action": "test.action",
                "company_id": str(company_id),
                "actor_id": str(actor_id),
            },
        )
        assert filtered.status_code == 200
        body = filtered.json()
        assert body["total"] == 3
        assert {item["action"] for item in body["items"]} == {"test.action"}
        assert {item["company_id"] for item in body["items"]} == {str(company_id)}
        assert {item["actor_id"] for item in body["items"]} == {str(actor_id)}
        assert set(body["items"][0]) == {
            "id",
            "action",
            "actor_id",
            "resource_type",
            "resource_id",
            "company_id",
            "occurred_at",
        }

        first = await client.get(path, params={"action": "test.action", "limit": 2, "offset": 0})
        second = await client.get(path, params={"action": "test.action", "limit": 2, "offset": 2})
        assert len(first.json()["items"]) == 2
        assert len(second.json()["items"]) == 1
        assert first.json()["items"][0]["id"] != first.json()["items"][1]["id"]
        repeated = await client.get(path, params={"action": "test.action", "limit": 2, "offset": 0})
        assert [item["id"] for item in first.json()["items"]] == [
            item["id"] for item in repeated.json()["items"]
        ]

        authorization = client.headers.pop("Authorization")
        try:
            assert (await client.get(path)).status_code == 401
        finally:
            client.headers["Authorization"] = authorization

        async with factory() as db:
            assignment = await db.scalar(select(UserRole).where(UserRole.user_id == actor_id))
            assert assignment is not None
            assignment.scope_type = "company"
            assignment.scope_id = str(company_id)
            await db.commit()
        assert (await client.get(path)).status_code == 403
    finally:
        # The migration deliberately makes audit rows append-only; the integration
        # runner uses a disposable PostgreSQL database, so test events need no cleanup.
        pass


async def test_pos_cash_is_site_scoped_and_does_not_touch_company_cash(cash_api) -> None:
    admin, factory, company_id, user_id, _ = cash_api
    site = await admin.post(
        "/api/v1/pos/sites", json={"company_id": str(company_id), "name": f"POS {uuid4()}"}
    )
    site_id = site.json()["id"]
    assignment = await admin.post(
        f"/api/v1/pos/sites/{site_id}/assignments",
        json={"user_id": str(user_id), "profile": "cajero"},
    )
    async with factory() as db:
        email = (await db.get(User, user_id)).email
    login = await admin.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": site_id,
            "email": email,
            "password": "integration-test-password",
        },
    )
    assert assignment.status_code == 201 and login.status_code == 200
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    path = "/api/v1/pos/cash/sessions"
    opened = await admin.post(
        path,
        json={"opening_amount": "12.50"},
        headers={**headers, "Idempotency-Key": "pos-open-replay"},
    )
    assert opened.status_code == 201
    assert opened.json()["opening_amount"] == "12.50"
    opened_replay = await admin.post(
        path,
        json={"opening_amount": "12.50"},
        headers={**headers, "Idempotency-Key": "pos-open-replay"},
    )
    assert opened_replay.content == opened.content
    assert opened.json()["site_id"] == site_id
    other_site = await admin.post(
        "/api/v1/pos/sites", json={"company_id": str(company_id), "name": f"Other POS {uuid4()}"}
    )
    other_site_id = other_site.json()["id"]
    await admin.post(
        f"/api/v1/pos/sites/{other_site_id}/assignments",
        json={"user_id": str(user_id), "profile": "supervisor"},
    )
    other_login = await admin.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": other_site_id,
            "email": email,
            "password": "integration-test-password",
        },
    )
    other_headers = {"Authorization": f"Bearer {other_login.json()['access_token']}"}
    other_opened = await admin.post(
        path,
        json={"opening_amount": "12.50"},
        headers={**other_headers, "Idempotency-Key": "pos-open-replay"},
    )
    assert other_opened.status_code == 201 and other_opened.json()["id"] != opened.json()["id"]
    listed = await admin.get(path, params={"limit": 50, "offset": 0}, headers=headers)
    assert listed.json()["items"][0]["id"] == opened.json()["id"]
    assert (
        await admin.post(path, json={"opening_amount": "1"}, headers=headers)
    ).status_code == 409
    close_path = f"{path}/{opened.json()['id']}/close"
    assert (
        await admin.post(
            close_path,
            json={"closing_amount": "11.00"},
            headers={**other_headers, "Idempotency-Key": "cross-site-close"},
        )
    ).status_code == 404
    closed = await admin.post(
        close_path,
        json={"closing_amount": "11.00"},
        headers={**headers, "Idempotency-Key": "pos-close-replay"},
    )
    replay = await admin.post(
        close_path,
        json={"closing_amount": "11.00"},
        headers={**headers, "Idempotency-Key": "pos-close-replay"},
    )
    assert closed.status_code == replay.status_code == 200 and closed.content == replay.content
    assert closed.json()["status"] == "closed"
    assert closed.json()["closing_amount"] == "11.00"
    cross_site_replay = await admin.post(
        close_path,
        json={"closing_amount": "11.00"},
        headers={**other_headers, "Idempotency-Key": "pos-close-replay"},
    )
    assert cross_site_replay.status_code == 404
    async with factory() as db:
        pos_record = await db.get(PosCashSession, opened.json()["id"])
        assert pos_record is not None and pos_record.site_id.int != 0
        assert (
            await db.scalar(
                select(func.count())
                .select_from(CashSession)
                .where(CashSession.company_id == company_id)
            )
            == 0
        )
    admin._transport.app.state.settings.pos_cash_enabled = False
    assert (await admin.get(path, headers=headers)).status_code == 503
