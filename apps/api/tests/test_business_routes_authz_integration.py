"""HTTP authorization regressions for orders, inventory, audit, and catalog."""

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
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import Company, Party, Role, User, UserRole
from app.main import create_app
from app.modules.catalog import models as _catalog_models  # noqa: F401
from app.modules.identity.security import hash_password
from app.modules.inventory import models as _inventory_models  # noqa: F401
from app.modules.orders import models as _order_models  # noqa: F401

pytestmark = pytest.mark.integration


@pytest.fixture
async def business_http() -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Business HTTP tests require the dedicated 'identity_test' database")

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
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        f"TRUNCATE TABLE {', '.join(table_names)}, login_rate_limits "
                        "RESTART IDENTITY CASCADE"
                    )
                )
            await engine.dispose()


async def test_sensitive_business_routes_reject_anonymous_fake_owner_and_company_scoped_owner(
    business_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = business_http
    password = "integration-test-password"
    company_names = (f"Company A {uuid4()}", f"Company B {uuid4()}")
    async with factory() as session:
        parties = [Party(party_type="company", display_name=name) for name in company_names]
        session.add_all(parties)
        await session.flush()
        companies = [
            Company(party_id=party.id, name=name)
            for party, name in zip(parties, company_names, strict=True)
        ]
        false_owner = User(
            email=f"fake-owner-{uuid4()}@example.test", password_hash=hash_password(password)
        )
        scoped_owner = User(
            email=f"scoped-owner-{uuid4()}@example.test", password_hash=hash_password(password)
        )
        fake_role = Role(name="owner", is_system=False)
        fake_email, scoped_email = false_owner.email, scoped_owner.email
        session.add_all([*companies, false_owner, scoped_owner, fake_role])
        await session.flush()
        session.add_all(
            [
                UserRole(user_id=false_owner.id, role_id=fake_role.id, scope_type="global"),
                UserRole(
                    user_id=scoped_owner.id,
                    role_id=fake_role.id,
                    scope_type="company",
                    scope_id=str(companies[0].id),
                ),
            ]
        )
        await session.commit()
        company_b_id = str(companies[1].id)

    async def login(email: str) -> dict[str, str]:
        response = await client.post(
            "/api/v1/auth/login", json={"email": email, "password": password}
        )
        assert response.status_code == 200
        return {"Authorization": f"Bearer {response.json()['access_token']}"}

    fake_auth, scoped_auth = await login(fake_email), await login(scoped_email)

    routes = [
        ("GET", f"/api/v1/orders?company_id={company_b_id}", None),
        ("GET", "/api/v1/inventory/owners", None),
        ("GET", f"/api/v1/audit/operations?company_id={company_b_id}", None),
        ("GET", "/api/v1/entities/audit", None),
        ("GET", "/api/v1/catalog/products", None),
    ]
    for method, path, body in routes:
        anonymous = await client.request(method, path, json=body)
        fake = await client.request(method, path, headers=fake_auth, json=body)
        company_a_only = await client.request(method, path, headers=scoped_auth, json=body)
        assert anonymous.status_code == 401, (path, anonymous.text)
        assert fake.status_code == 403, (path, fake.text)
        assert company_a_only.status_code == 403, (path, company_a_only.text)
