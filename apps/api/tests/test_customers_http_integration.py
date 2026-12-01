"""HTTP integration tests for the global customer directory."""

from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncIterator
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import Role, User, UserRole
from app.main import create_app
from app.modules.customers.models import Customer, CustomerAuditEvent
from app.modules.identity.security import hash_password

pytestmark = pytest.mark.integration
PASSWORD = "integration-test-password"


@pytest.fixture
async def customers_http() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Customer integration tests require the dedicated 'identity_test' database")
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


async def _auth(
    client: AsyncClient, factory: async_sessionmaker[AsyncSession], *, owner: bool = True
) -> dict[str, str]:
    email = f"customer-test-{uuid4()}@example.test"
    async with factory() as session:
        user = User(email=email, password_hash=hash_password(PASSWORD), is_active=True)
        session.add(user)
        if owner:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
    response = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_customer_crud_search_soft_delete_and_pii_free_audit(
    customers_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = customers_http
    auth = await _auth(client, factory)
    created = await client.post("/api/v1/customers", json={"name": "  Ana Cliente  "}, headers=auth)
    assert created.status_code == 201, created.text
    item = created.json()
    assert item["name"] == "Ana Cliente"
    assert UUID(item["id"])
    assert item["created_at"] and item["updated_at"]
    assert item["deleted_at"] is None

    listed = await client.get(
        "/api/v1/customers", params={"search": "ana", "limit": 1}, headers=auth
    )
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["items"][0]["id"] == item["id"]

    updated = await client.patch(
        f"/api/v1/customers/{item['id']}", json={"name": "Ana Nueva"}, headers=auth
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Ana Nueva"
    deleted = await client.delete(f"/api/v1/customers/{item['id']}", headers=auth)
    assert deleted.status_code == 204
    assert (await client.get(f"/api/v1/customers/{item['id']}", headers=auth)).status_code == 404
    assert (await client.get("/api/v1/customers", headers=auth)).json()["total"] == 0
    async with factory() as session:
        row = await session.get(Customer, UUID(item["id"]))
        assert row is not None and row.deleted_at is not None
        audit = (await session.scalars(select(CustomerAuditEvent))).all()
        assert [event.action for event in audit] == ["created", "updated", "deleted"]
        assert all(event.customer_id == row.id for event in audit)
        assert not hasattr(audit[0], "name")


async def test_customer_validation_owner_only_and_audit_failure_rolls_back(
    customers_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = customers_http
    staff_auth = await _auth(client, factory, owner=False)
    assert (
        await client.post("/api/v1/customers", json={"name": "No"}, headers=staff_auth)
    ).status_code == 403
    owner_auth = await _auth(client, factory)
    assert (
        await client.post("/api/v1/customers", json={"name": "  "}, headers=owner_auth)
    ).status_code == 422
    assert (
        await client.post(
            "/api/v1/customers", json={"name": "Valid", "email": "x@y.test"}, headers=owner_auth
        )
    ).status_code == 422

    async with factory() as session:
        await session.execute(
            text(
                "CREATE FUNCTION reject_customer_audit() RETURNS trigger LANGUAGE plpgsql AS $$ "
                "BEGIN RAISE EXCEPTION 'audit unavailable'; END $$"
            )
        )
        await session.execute(
            text(
                "CREATE TRIGGER reject_customer_audit BEFORE INSERT ON customer_audit_events "
                "FOR EACH ROW EXECUTE FUNCTION reject_customer_audit()"
            )
        )
        await session.commit()
    with pytest.raises(DBAPIError):
        await client.post("/api/v1/customers", json={"name": "Will Roll Back"}, headers=owner_auth)
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Customer)) == 0
        assert await session.scalar(select(func.count()).select_from(CustomerAuditEvent)) == 0
        await session.execute(text("DROP TRIGGER reject_customer_audit ON customer_audit_events"))
        await session.execute(text("DROP FUNCTION reject_customer_audit()"))
        await session.commit()


async def test_update_queued_after_soft_delete_returns_404_and_audits_atomically(
    customers_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = customers_http
    auth = await _auth(client, factory)
    created = await client.post("/api/v1/customers", json={"name": "Concurrent"}, headers=auth)
    assert created.status_code == 201, created.text
    customer_id = UUID(created.json()["id"])

    async with factory() as lock_session:
        await lock_session.execute(
            select(Customer).where(Customer.id == customer_id).with_for_update()
        )

        deletion = asyncio.create_task(
            client.delete(f"/api/v1/customers/{customer_id}", headers=auth)
        )
        for _ in range(200):
            async with factory() as observer:
                waiting = await observer.scalar(
                    text(
                        "SELECT count(*) FROM pg_stat_activity "
                        "WHERE datname = current_database() AND wait_event_type = 'Lock' "
                        "AND query ILIKE '%customers.deleted_at%'"
                    )
                )
            if waiting:
                break
            await asyncio.sleep(0.01)
        else:
            deletion.cancel()
            pytest.fail("DELETE did not block on the held PostgreSQL row lock")

        update = asyncio.create_task(
            client.patch(
                f"/api/v1/customers/{customer_id}",
                json={"name": "Must Not Win"},
                headers=auth,
            )
        )
        try:
            for _ in range(200):
                async with factory() as observer:
                    waiting = await observer.scalar(
                        text(
                            "SELECT count(*) FROM pg_stat_activity "
                            "WHERE datname = current_database() AND wait_event_type = 'Lock' "
                            "AND query ILIKE '%customers.deleted_at%'"
                        )
                    )
                if waiting >= 2:
                    break
                await asyncio.sleep(0.01)
            else:
                pytest.fail("PATCH did not queue behind DELETE on the PostgreSQL row lock")
        finally:
            await lock_session.rollback()

        deleted = await deletion
        updated = await update

    assert deleted.status_code == 204
    assert updated.status_code == 404, updated.text
    async with factory() as session:
        row = await session.get(Customer, customer_id)
        assert row is not None and row.name == "Concurrent" and row.deleted_at is not None
        actions = list(
            await session.scalars(
                select(CustomerAuditEvent.action)
                .where(CustomerAuditEvent.customer_id == customer_id)
                .order_by(CustomerAuditEvent.occurred_at, CustomerAuditEvent.action)
            )
        )
        assert actions == ["created", "deleted"]
