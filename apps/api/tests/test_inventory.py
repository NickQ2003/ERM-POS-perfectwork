"""Inventory contract and PostgreSQL integration tests."""

from __future__ import annotations

import asyncio
import os
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy.engine import make_url

from app.modules.inventory.schemas import MovementInput, ReservationInput


def test_movement_requires_decimal_nonzero_quantity_and_reason() -> None:
    movement = MovementInput(
        owner_party_id=str(uuid4()),
        variant_id=str(uuid4()),
        location_id=str(uuid4()),
        movement_type="receipt",
        quantity="2.375",
        reason="Initial count",
        idempotency_key="initial-count-001",
    )
    assert movement.quantity == Decimal("2.375")
    with pytest.raises(ValidationError):
        MovementInput(
            owner_party_id=str(uuid4()),
            variant_id=str(uuid4()),
            location_id=str(uuid4()),
            movement_type="receipt",
            quantity="0",
            reason="x",
            idempotency_key="zero",
        )
    with pytest.raises(ValidationError):
        MovementInput(
            owner_party_id=str(uuid4()),
            variant_id=str(uuid4()),
            location_id=str(uuid4()),
            movement_type="receipt",
            quantity="1",
            reason=" ",
            idempotency_key="no-reason",
        )


def test_reservation_contract_requires_positive_decimal_and_explicit_reference() -> None:
    payload = ReservationInput(
        owner_party_id=str(uuid4()),
        variant_id=str(uuid4()),
        location_id=str(uuid4()),
        quantity="1.250",
        reference="order-42",
        reason="Order allocation",
        idempotency_key="reserve-42",
    )
    assert payload.quantity == Decimal("1.250")
    with pytest.raises(ValidationError):
        ReservationInput(
            owner_party_id=str(uuid4()),
            variant_id=str(uuid4()),
            location_id=str(uuid4()),
            quantity="-1",
            reference="order-43",
            reason="x",
            idempotency_key="reserve-43",
        )
    with pytest.raises(ValidationError):
        ReservationInput(
            owner_party_id=str(uuid4()),
            variant_id=str(uuid4()),
            location_id=str(uuid4()),
            quantity="1",
            reference=" ",
            reason="x",
            idempotency_key="reserve-44",
        )


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="dedicated ephemeral PostgreSQL required",
)
def test_inventory_migration_downgrade_and_upgrade() -> None:
    from alembic import command
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import create_async_engine
    from tests.test_migrations import _alembic_config

    url = os.environ["TEST_DATABASE_URL"]
    if make_url(url).database != "identity_test":
        pytest.fail("Inventory integration tests require dedicated 'identity_test'")
    config = _alembic_config(url)
    command.upgrade(config, "head")
    command.downgrade(config, "0003_catalog")
    command.upgrade(config, "head")

    async def verify_tables() -> None:
        engine = create_async_engine(url)
        try:
            async with engine.connect() as connection:
                result = await connection.execute(
                    text(
                        "SELECT table_name FROM information_schema.tables "
                        "WHERE table_schema = 'public'"
                    )
                )
                tables = {row[0] for row in result}
                assert {"inventory_balances", "inventory_movements"} <= tables
        finally:
            await engine.dispose()

    asyncio.run(verify_tables())


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="dedicated ephemeral PostgreSQL required"
)
async def test_inventory_movement_idempotency_and_owner_authorization() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy import delete, select, text
    from sqlalchemy.exc import DBAPIError
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Location, Party, Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password
    from app.modules.inventory.models import InventoryMovement

    url = os.environ["TEST_DATABASE_URL"]
    if make_url(url).database != "identity_test":
        pytest.fail("Inventory integration tests require dedicated 'identity_test'")
    command.upgrade(_alembic_config(url), "head")
    engine = create_async_engine(url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=url,
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        )
    )
    app.state.engine, app.state.session_factory = engine, factory
    suffix = str(uuid4())
    try:
        async with factory() as session:
            owner_party = Party(party_type="natural_person", display_name="Inventory owner")
            company_party = Party(party_type="company", display_name="Not owner")
            session.add_all([owner_party, company_party])
            await session.flush()
            location = Location(name="Plant")
            product = CatalogProduct(name="Test", product_type="physical")
            role = await session.scalar(
                select(Role).where(Role.name == "owner", Role.is_system.is_(True))
            )
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
            owner = User(
                email=f"inventory-owner-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            outsider = User(
                email=f"inventory-outsider-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            second_owner = User(
                email=f"inventory-owner-two-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            empty_location = Location(name="Empty plant")
            session.add_all(
                [location, empty_location, product, role, owner, outsider, second_owner]
            )
            await session.flush()
            variant = CatalogVariant(product_id=product.id, sku=f"INV-{suffix}", name="Variant")
            owner_grant = UserRole(user_id=owner.id, role_id=role.id, scope_type="global")
            session.add_all([variant, owner_grant])
            await session.commit()
            owner_id, second_owner_id, role_id = owner.id, second_owner.id, role.id
            ids = (owner_party.id, company_party.id, location.id, variant.id, empty_location.id)
            session.add(
                UserRole(
                    user_id=outsider.id,
                    role_id=role.id,
                    scope_type="company",
                    scope_id=str(uuid4()),
                )
            )
            await session.commit()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:

            async def auth(email: str) -> dict[str, str]:
                response = await client.post(
                    "/api/v1/auth/login",
                    json={"email": email, "password": "integration-test-password"},
                )
                return {"Authorization": f"Bearer {response.json()['access_token']}"}

            owner_headers = await auth(f"inventory-owner-{suffix}@example.test")
            second_owner_headers = await auth(f"inventory-owner-two-{suffix}@example.test")
            outsider_headers = await auth(f"inventory-outsider-{suffix}@example.test")
            body = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[3]),
                "location_id": str(ids[2]),
                "movement_type": "receipt",
                "quantity": "5.250",
                "reason": "Initial count",
                "idempotency_key": suffix,
            }
            created = await client.post(
                "/api/v1/inventory/movements", json=body, headers=owner_headers
            )
            repeated = await client.post(
                "/api/v1/inventory/movements", json=body, headers=owner_headers
            )
            async with factory.begin() as session:
                await session.execute(
                    delete(UserRole).where(
                        UserRole.user_id == owner_id, UserRole.role_id == role_id
                    )
                )
                session.add(UserRole(user_id=second_owner_id, role_id=role_id, scope_type="global"))
            replayed_by_other_actor = await client.post(
                "/api/v1/inventory/movements", json=body, headers=second_owner_headers
            )
            async with factory.begin() as session:
                await session.execute(
                    delete(UserRole).where(
                        UserRole.user_id == second_owner_id, UserRole.role_id == role_id
                    )
                )
                session.add(UserRole(user_id=owner_id, role_id=role_id, scope_type="global"))
            conflicting_retry = await client.post(
                "/api/v1/inventory/movements",
                json={**body, "quantity": "6"},
                headers=owner_headers,
            )
            wrong_owner = await client.post(
                "/api/v1/inventory/movements",
                json={
                    **body,
                    "owner_party_id": str(ids[1]),
                    "idempotency_key": suffix + "-company",
                },
                headers=owner_headers,
            )
            denied = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[3]),
                    "location_id": str(ids[2]),
                },
                headers=outsider_headers,
            )
            issue_a = {
                **body,
                "movement_type": "issue",
                "quantity": "-4",
                "idempotency_key": suffix + "-issue-a",
            }
            issue_b = {
                **body,
                "movement_type": "issue",
                "quantity": "-4",
                "idempotency_key": suffix + "-issue-b",
            }
            concurrent = await asyncio.gather(
                client.post("/api/v1/inventory/movements", json=issue_a, headers=owner_headers),
                client.post("/api/v1/inventory/movements", json=issue_b, headers=owner_headers),
            )
            assert created.status_code == 201
            assert repeated.status_code == 200 and repeated.json()["id"] == created.json()["id"]
            assert replayed_by_other_actor.status_code == 409
            assert conflicting_retry.status_code == 409
            assert wrong_owner.status_code == 422
            assert denied.status_code == 403

            availability = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[3]),
                    "location_id": str(ids[2]),
                },
                headers=owner_headers,
            )
            assert availability.status_code == 200
            assert availability.json()["physical"] == "1.250000"
            assert availability.json()["reserved"] == "0"
            assert availability.json()["available"] == "1.250000"

            # Concurrent first movements for the same previously absent balance must
            # serialize before insert, preserving both movements and the final sum.
            first_receipt = {
                **body,
                "location_id": str(ids[4]),
                "quantity": "2",
                "idempotency_key": suffix + "-empty-a",
            }
            second_receipt = {
                **first_receipt,
                "quantity": "3",
                "idempotency_key": suffix + "-empty-b",
            }
            first_use_race = await asyncio.gather(
                client.post(
                    "/api/v1/inventory/movements", json=first_receipt, headers=owner_headers
                ),
                client.post(
                    "/api/v1/inventory/movements", json=second_receipt, headers=owner_headers
                ),
            )
            assert [response.status_code for response in first_use_race] == [201, 201]
            first_use_balances = {
                Decimal(response.json()["balance_after"]) for response in first_use_race
            }
            assert first_use_balances in (
                {Decimal("2"), Decimal("5")},
                {Decimal("3"), Decimal("5")},
            )
            empty_availability = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[3]),
                    "location_id": str(ids[4]),
                },
                headers=owner_headers,
            )
            assert empty_availability.json()["physical"] == "5.000000"
            assert empty_availability.json()["available"] == "5.000000"
            reservation_body = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[3]),
                "location_id": str(ids[4]),
                "quantity": "3",
                "reference": suffix + "-allocation",
                "reason": "MVP allocation",
                "idempotency_key": suffix + "-reserve",
            }
            reservation_race = await asyncio.gather(
                client.post(
                    "/api/v1/inventory/reservations", json=reservation_body, headers=owner_headers
                ),
                client.post(
                    "/api/v1/inventory/reservations",
                    json={
                        **reservation_body,
                        "reference": suffix + "-allocation-2",
                        "idempotency_key": suffix + "-reserve-2",
                    },
                    headers=owner_headers,
                ),
            )
            assert sorted(response.status_code for response in reservation_race) == [201, 409]
            successful_reservation_response = next(
                response for response in reservation_race if response.status_code == 201
            )
            successful_reservation_body = (
                reservation_body
                if successful_reservation_response.json()["idempotency_key"]
                == reservation_body["idempotency_key"]
                else {
                    **reservation_body,
                    "reference": suffix + "-allocation-2",
                    "idempotency_key": suffix + "-reserve-2",
                }
            )
            same_reservation_retry = await client.post(
                "/api/v1/inventory/reservations",
                json=successful_reservation_body,
                headers=owner_headers,
            )
            assert same_reservation_retry.status_code == 200
            blocked_issue = await client.post(
                "/api/v1/inventory/movements",
                json={
                    **first_receipt,
                    "movement_type": "issue",
                    "quantity": "-3",
                    "idempotency_key": suffix + "-blocked",
                },
                headers=owner_headers,
            )
            assert blocked_issue.status_code == 409
            release_body = {"idempotency_key": suffix + "-release"}
            reservation_id = successful_reservation_response.json()["id"]
            released = await client.post(
                f"/api/v1/inventory/reservations/{reservation_id}/release",
                json=release_body,
                headers=owner_headers,
            )
            released_retry = await client.post(
                f"/api/v1/inventory/reservations/{reservation_id}/release",
                json=release_body,
                headers=owner_headers,
            )
            assert released.status_code == released_retry.status_code == 200
            assert released.json()["status"] == "released"
            empty_kardex = await client.get(
                "/api/v1/inventory/kardex",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[3]),
                    "location_id": str(ids[4]),
                },
                headers=owner_headers,
            )
            kardex_rows = empty_kardex.json()
            assert len(kardex_rows) == 2
            assert [(row["created_at"], row["id"]) for row in kardex_rows] == sorted(
                ((row["created_at"], row["id"]) for row in kardex_rows), reverse=True
            )
            assert sorted(response.status_code for response in concurrent) == [201, 409]
            async with factory() as session:
                movements = (
                    await session.scalars(
                        select(InventoryMovement).where(InventoryMovement.idempotency_key == suffix)
                    )
                ).all()
                assert len(movements) == 1 and movements[0].quantity == Decimal("5.250")
                with pytest.raises(DBAPIError):
                    async with session.begin_nested():
                        await session.execute(
                            text("UPDATE inventory_movements SET reason='rewritten' WHERE id=:id"),
                            {"id": movements[0].id},
                        )
                with pytest.raises(DBAPIError):
                    async with session.begin_nested():
                        await session.execute(
                            text("DELETE FROM inventory_movements WHERE id=:id"),
                            {"id": movements[0].id},
                        )
    finally:
        await engine.dispose()
