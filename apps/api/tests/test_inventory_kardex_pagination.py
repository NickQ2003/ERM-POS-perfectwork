"""HTTP coverage for conservative kardex pagination."""

from __future__ import annotations

import os
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.engine import make_url


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="dedicated ephemeral PostgreSQL required"
)
async def test_kardex_offset_keeps_list_shape_filters_and_owner_isolation() -> None:
    from alembic import command
    from sqlalchemy import select
    from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Location, Party, Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password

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
    password = "integration-test-password"
    try:
        async with factory() as session:
            party = Party(party_type="natural_person", display_name=f"Owner {suffix}")
            other_party = Party(party_type="natural_person", display_name=f"Other {suffix}")
            location = Location(name=f"Location {suffix}")
            other_location = Location(name=f"Other location {suffix}")
            product = CatalogProduct(name=f"Product {suffix}", product_type="physical")
            role = await session.scalar(
                select(Role).where(Role.name == "owner", Role.is_system.is_(True))
            )
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
            user = User(
                email=f"kardex-{suffix}@example.test", password_hash=hash_password(password)
            )
            outsider = User(
                email=f"kardex-outsider-{suffix}@example.test",
                password_hash=hash_password(password),
            )
            session.add_all([party, other_party, location, other_location, product, user, outsider])
            await session.flush()
            variant = CatalogVariant(product_id=product.id, sku=f"K-{suffix}", name="Variant")
            other_variant = CatalogVariant(product_id=product.id, sku=f"KO-{suffix}", name="Other")
            session.add_all(
                [
                    variant,
                    other_variant,
                    UserRole(user_id=user.id, role_id=role.id, scope_type="global"),
                    UserRole(
                        user_id=outsider.id,
                        role_id=role.id,
                        scope_type="company",
                        scope_id=str(uuid4()),
                    ),
                ]
            )
            await session.commit()
            ids = (
                party.id,
                other_party.id,
                location.id,
                other_location.id,
                variant.id,
                other_variant.id,
            )

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:

            async def login(email: str) -> dict[str, str]:
                response = await client.post(
                    "/api/v1/auth/login", json={"email": email, "password": password}
                )
                assert response.status_code == 200
                return {"Authorization": f"Bearer {response.json()['access_token']}"}

            headers = await login(f"kardex-{suffix}@example.test")
            outsider_headers = await login(f"kardex-outsider-{suffix}@example.test")
            base = {
                "owner_party_id": str(ids[0]),
                "variant_id": str(ids[4]),
                "location_id": str(ids[2]),
            }
            for index in range(5):
                created = await client.post(
                    "/api/v1/inventory/movements",
                    json={
                        **base,
                        "movement_type": "receipt",
                        "quantity": "1",
                        "reason": "Pagination fixture",
                        "idempotency_key": f"{suffix}-{index}",
                    },
                    headers=headers,
                )
                assert created.status_code == 201
            # Same endpoint, different owner, variant, and location must not leak into pages.
            for changed in (
                {**base, "owner_party_id": str(ids[1])},
                {**base, "variant_id": str(ids[5])},
                {**base, "location_id": str(ids[3])},
            ):
                created = await client.post(
                    "/api/v1/inventory/movements",
                    json={
                        **changed,
                        "movement_type": "receipt",
                        "quantity": "1",
                        "reason": "Filter fixture",
                        "idempotency_key": (
                            f"{suffix}-filter-{changed['owner_party_id']}-"
                            f"{changed['variant_id']}-{changed['location_id']}"
                        ),
                    },
                    headers=headers,
                )
                assert created.status_code == 201

            pages = [
                await client.get(
                    "/api/v1/inventory/kardex",
                    params={**base, "limit": 2, "offset": offset},
                    headers=headers,
                )
                for offset in (0, 2, 4)
            ]
            assert all(response.status_code == 200 for response in pages)
            rows = [row for response in pages for row in response.json()]
            assert [len(response.json()) for response in pages] == [2, 2, 1]
            assert len({row["id"] for row in rows}) == 5
            assert all(
                row["owner_party_id"] == str(ids[0])
                and row["variant_id"] == str(ids[4])
                and row["location_id"] == str(ids[2])
                for row in rows
            )
            default_page = await client.get(
                "/api/v1/inventory/kardex", params=base, headers=headers
            )
            assert default_page.status_code == 200 and isinstance(default_page.json(), list)
            assert len(default_page.json()) == 5
            assert (
                await client.get(
                    "/api/v1/inventory/kardex",
                    params={**base, "offset": -1},
                    headers=headers,
                )
            ).status_code == 422
            assert (
                await client.get("/api/v1/inventory/kardex", params=base, headers=outsider_headers)
            ).status_code == 403
    finally:
        await engine.dispose()
