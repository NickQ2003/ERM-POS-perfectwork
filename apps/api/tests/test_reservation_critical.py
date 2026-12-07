"""Critical PostgreSQL integration coverage for inventory reservations."""

from __future__ import annotations

import asyncio
import os
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="dedicated ephemeral PostgreSQL required"
)
async def test_reservation_concurrency_replay_flag_and_atomic_rollback() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Location, Party, Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password
    from app.modules.inventory.models import (
        InventoryBalance,
        InventoryMovement,
        InventoryReservation,
        InventoryReservationEvent,
        InventoryReservationOperation,
    )

    url = os.environ["TEST_DATABASE_URL"]
    if make_url(url).database != "identity_test":
        pytest.fail("Reservation integration tests require dedicated 'identity_test'")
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
    password = "reservation-test-password"
    try:
        async with factory() as session:
            owner_party = Party(party_type="natural_person", display_name="Reservation owner")
            location = Location(name=f"Reservation location {suffix}")
            product = CatalogProduct(name=f"Reservation product {suffix}", product_type="physical")
            role = await session.scalar(
                select(Role).where(Role.name == "owner", Role.is_system.is_(True))
            )
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
            actor = User(
                email=f"reservation-{suffix}@example.test", password_hash=hash_password(password)
            )
            other = User(
                email=f"reservation-other-{suffix}@example.test",
                password_hash=hash_password(password),
            )
            unprivileged = User(
                email=f"reservation-unprivileged-{suffix}@example.test",
                password_hash=hash_password(password),
            )
            session.add_all([owner_party, location, product, actor, other, unprivileged])
            await session.flush()
            variant = CatalogVariant(product_id=product.id, sku=f"RSV-{suffix}", name="Variant")
            session.add_all(
                [
                    variant,
                    UserRole(user_id=actor.id, role_id=role.id, scope_type="global"),
                ]
            )
            await session.flush()
            stock = InventoryBalance(
                owner_party_id=owner_party.id,
                variant_id=variant.id,
                location_id=location.id,
                quantity=Decimal("10"),
            )
            session.add(stock)
            ids = (owner_party.id, variant.id, location.id)
            actor_id, other_id, role_id = actor.id, other.id, role.id
            await session.commit()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            assert (
                await client.get(
                    "/api/v1/inventory/availability",
                    params={
                        "owner_party_id": str(ids[0]),
                        "variant_id": str(ids[1]),
                        "location_id": str(ids[2]),
                    },
                )
            ).status_code == 401

            async def headers(email: str) -> dict[str, str]:
                login = await client.post(
                    "/api/v1/auth/login", json={"email": email, "password": password}
                )
                assert login.status_code == 200
                return {"Authorization": f"Bearer {login.json()['access_token']}"}

            owner_headers = await headers(f"reservation-{suffix}@example.test")
            other_headers = await headers(f"reservation-other-{suffix}@example.test")
            unprivileged_headers = await headers(f"reservation-unprivileged-{suffix}@example.test")
            base = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[1]),
                "location_id": str(ids[2]),
                "quantity": "7",
                "reference": f"race-{suffix}",
                "reason": "critical test",
                "idempotency_key": f"reserve-{suffix}",
            }
            forbidden = await client.post(
                "/api/v1/inventory/reservations", json=base, headers=unprivileged_headers
            )
            assert forbidden.status_code == 403

            # Concurrent reservations cannot overbook; exactly one succeeds.
            raced = await asyncio.gather(
                *(
                    client.post(
                        "/api/v1/inventory/reservations",
                        json={**base, "idempotency_key": f"{base['idempotency_key']}-{i}"},
                        headers=owner_headers,
                    )
                    for i in range(2)
                )
            )
            assert sorted(response.status_code for response in raced) == [201, 409]
            reservation = next(response.json() for response in raced if response.status_code == 201)
            available = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[1]),
                    "location_id": str(ids[2]),
                },
                headers=owner_headers,
            )
            assert available.status_code == 200
            assert available.json()["physical"] == "10.000000"
            assert available.json()["reserved"] == "7.000000"
            assert available.json()["available"] == "3.000000"
            replay = await client.post(
                "/api/v1/inventory/reservations",
                json={
                    **base,
                    "idempotency_key": reservation["idempotency_key"],
                },
                headers=owner_headers,
            )
            assert replay.status_code == 200 and replay.json()["id"] == reservation["id"]

            # An issue racing an active reservation must preserve reserved stock.
            release_key = f"release-{suffix}"
            release_url = f"/api/v1/inventory/reservations/{reservation['id']}/release"
            issue = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[1]),
                "location_id": str(ids[2]),
                "movement_type": "issue",
                "quantity": "-4",
                "reason": "race issue",
                "idempotency_key": f"issue-{suffix}",
            }
            issue_race = await asyncio.gather(
                client.post("/api/v1/inventory/movements", json=issue, headers=owner_headers),
                client.post(
                    release_url, json={"idempotency_key": release_key}, headers=owner_headers
                ),
            )
            # Either the issue sees the active reservation and is rejected, or release
            # linearizes first and the issue succeeds. The final available stock is nonnegative.
            assert sorted(response.status_code for response in issue_race) in (
                [200, 409],
                [200, 201],
            )
            released = next(
                response for response in issue_race if response.request.url.path == release_url
            )
            assert released.status_code == 200 and released.json()["status"] == "released"
            availability_after_release = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[1]),
                    "location_id": str(ids[2]),
                },
                headers=owner_headers,
            )
            assert Decimal(availability_after_release.json()["reserved"]) == Decimal("0")
            released_issue = await client.post(
                "/api/v1/inventory/movements",
                json={**issue, "quantity": "-1", "idempotency_key": f"post-release-issue-{suffix}"},
                headers=owner_headers,
            )
            assert released_issue.status_code == 201
            availability_after_issue = await client.get(
                "/api/v1/inventory/availability",
                params={
                    "owner_party_id": str(ids[0]),
                    "variant_id": str(ids[1]),
                    "location_id": str(ids[2]),
                },
                headers=owner_headers,
            )
            assert Decimal(availability_after_issue.json()["physical"]) == Decimal("9")
            assert Decimal(availability_after_issue.json()["available"]) == Decimal("9")
            release_replay = await client.post(
                release_url, json={"idempotency_key": release_key}, headers=owner_headers
            )
            assert (
                release_replay.status_code == 200 and release_replay.json()["status"] == "released"
            )
            other_key = await client.post(
                release_url,
                json={"idempotency_key": f"other-release-{suffix}"},
                headers=owner_headers,
            )
            assert other_key.status_code == 409

            # Reservation listing is owner-only, requires the complete stock identity,
            # paginates deterministically, and returns an allowlisted safe projection.
            second_reservation = await client.post(
                "/api/v1/inventory/reservations",
                json={
                    **base,
                    "quantity": "1",
                    "reference": f"second-{suffix}",
                    "idempotency_key": f"second-reserve-{suffix}",
                },
                headers=owner_headers,
            )
            assert second_reservation.status_code == 201
            list_params = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[1]),
                "location_id": str(ids[2]),
                "limit": 1,
            }
            listed_first = await client.get(
                "/api/v1/inventory/reservations", params=list_params, headers=owner_headers
            )
            listed_second = await client.get(
                "/api/v1/inventory/reservations",
                params={**list_params, "offset": 1},
                headers=owner_headers,
            )
            released_only = await client.get(
                "/api/v1/inventory/reservations",
                params={**list_params, "status": "released"},
                headers=owner_headers,
            )
            active_only = await client.get(
                "/api/v1/inventory/reservations",
                params={**list_params, "status": "active"},
                headers=owner_headers,
            )
            denied_list = await client.get(
                "/api/v1/inventory/reservations", params=list_params, headers=unprivileged_headers
            )
            missing_filter = await client.get(
                "/api/v1/inventory/reservations",
                params={"owner_party_id": str(ids[0]), "variant_id": str(ids[1])},
                headers=owner_headers,
            )
            assert [listed_first.status_code, listed_second.status_code] == [200, 200]
            first_page, second_page = listed_first.json(), listed_second.json()
            assert len(first_page) == len(second_page) == 1
            assert first_page[0]["id"] != second_page[0]["id"]
            assert [row["status"] for row in released_only.json()] == ["released"]
            assert [row["status"] for row in active_only.json()] == ["active"]
            assert denied_list.status_code == 403 and missing_filter.status_code == 422
            assert "idempotency_key" not in first_page[0]
            assert "release_idempotency_key" not in first_page[0]
            assert "reason" not in first_page[0] and "reference" not in first_page[0]

            # Flag is enforced at the HTTP boundary and leaves state untouched.
            app.state.settings.inventory_reservations_enabled = False
            disabled = await client.post(
                "/api/v1/inventory/reservations",
                json={
                    **base,
                    "reference": f"disabled-{suffix}",
                    "idempotency_key": f"disabled-{suffix}",
                },
                headers=owner_headers,
            )
            assert disabled.status_code == 503
            app.state.settings.inventory_reservations_enabled = True

            # A real PostgreSQL trigger failure while writing the audit event must roll
            # back the reservation and both idempotency/audit rows in the same transaction.
            async with factory() as session:
                await session.execute(
                    text("""
                    CREATE FUNCTION fail_reservation_audit_for_test() RETURNS trigger AS $$
                    BEGIN RAISE EXCEPTION 'injected audit write failure'; END;
                    $$ LANGUAGE plpgsql
                """)
                )
                await session.execute(
                    text("""
                    CREATE TRIGGER fail_reservation_audit_for_test
                    BEFORE INSERT ON inventory_reservation_events
                    FOR EACH ROW EXECUTE FUNCTION fail_reservation_audit_for_test()
                """)
                )
                await session.commit()
            error_transport = ASGITransport(app=app, raise_app_exceptions=False)
            async with AsyncClient(
                transport=error_transport, base_url="http://test"
            ) as error_client:
                audit_failure = await error_client.post(
                    "/api/v1/inventory/reservations",
                    json={
                        **base,
                        "quantity": "1",
                        "reference": f"audit-fail-{suffix}",
                        "idempotency_key": f"audit-fail-{suffix}",
                    },
                    headers=owner_headers,
                )
            assert audit_failure.status_code == 500
            async with factory() as session:
                await session.execute(
                    text(
                        "DROP TRIGGER fail_reservation_audit_for_test "
                        "ON inventory_reservation_events"
                    )
                )
                await session.execute(text("DROP FUNCTION fail_reservation_audit_for_test()"))
                await session.commit()
                assert (
                    await session.scalar(
                        select(func.count())
                        .select_from(InventoryReservation)
                        .where(InventoryReservation.idempotency_key == f"audit-fail-{suffix}")
                    )
                    == 0
                )
                assert (
                    await session.scalar(
                        select(func.count())
                        .select_from(InventoryReservationOperation)
                        .where(
                            InventoryReservationOperation.idempotency_key == f"audit-fail-{suffix}"
                        )
                    )
                    == 0
                )
                assert (
                    await session.scalar(
                        select(func.count())
                        .select_from(InventoryReservationEvent)
                        .where(
                            InventoryReservationEvent.reservation_id.in_(
                                [reservation["id"], second_reservation.json()["id"]]
                            )
                        )
                    )
                    == 3
                )

            # The database trigger, not merely the API, enforces append-only audit rows.
            async with factory() as session:
                with pytest.raises(Exception, match="append-only"):
                    await session.execute(
                        text(
                            "UPDATE inventory_reservation_events SET action = 'tampered' "
                            "WHERE reservation_id = :id"
                        ),
                        {"id": reservation["id"]},
                    )
                await session.rollback()

            # Insufficient reservation must not persist a row or alter physical stock.
            too_large = await client.post(
                "/api/v1/inventory/reservations",
                json={
                    **base,
                    "quantity": "100",
                    "reference": f"rollback-{suffix}",
                    "idempotency_key": f"rollback-{suffix}",
                },
                headers=owner_headers,
            )
            assert too_large.status_code == 409

            async with factory.begin() as session:
                await session.execute(
                    delete(UserRole).where(
                        UserRole.user_id == actor_id, UserRole.role_id == role_id
                    )
                )
                session.add(UserRole(user_id=other_id, role_id=role_id, scope_type="global"))
            replay_other_actor = await client.post(
                "/api/v1/inventory/reservations",
                json={**base, "idempotency_key": reservation["idempotency_key"]},
                headers=other_headers,
            )
            other_actor = await client.post(
                release_url, json={"idempotency_key": release_key}, headers=other_headers
            )
            assert replay_other_actor.status_code == other_actor.status_code == 409

        async with factory() as session:
            reservations = (
                await session.scalars(
                    select(InventoryReservation).where(
                        InventoryReservation.owner_party_id == ids[0],
                        InventoryReservation.variant_id == ids[1],
                    )
                )
            ).all()
            assert len(reservations) == 2
            assert sorted(row.status for row in reservations) == ["active", "released"]
            assert (
                await session.scalar(
                    select(func.count())
                    .select_from(InventoryReservation)
                    .where(InventoryReservation.idempotency_key == f"rollback-{suffix}")
                )
                == 0
            )
            physical = await session.scalar(
                select(InventoryBalance.quantity).where(
                    InventoryBalance.owner_party_id == ids[0],
                    InventoryBalance.variant_id == ids[1],
                )
            )
            assert physical in (Decimal("9.000"), Decimal("5.000"))
            movements = (
                await session.scalars(
                    select(InventoryMovement).where(
                        InventoryMovement.idempotency_key == f"issue-{suffix}"
                    )
                )
            ).all()
            assert len(movements) == (1 if physical == Decimal("5.000") else 0)
    finally:
        await engine.dispose()


def test_inventory_reservations_flag_reads_app_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import Settings

    monkeypatch.setenv("APP_INVENTORY_RESERVATIONS_ENABLED", "false")
    assert Settings(_env_file=None).inventory_reservations_enabled is False
    monkeypatch.setenv("APP_INVENTORY_RESERVATIONS_ENABLED", "true")
    assert Settings(_env_file=None).inventory_reservations_enabled is True
