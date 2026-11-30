"""Concurrent catalog publication integration test (dedicated PostgreSQL only)."""

from __future__ import annotations

import asyncio
import os
from collections.abc import AsyncIterator
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db.models import AuthSession, Company, Party, Role, User, UserRole
from app.main import create_app
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.identity.security import hash_password

pytestmark = pytest.mark.integration


@pytest.fixture
async def publication_api() -> (
    AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession], object, object]]
):
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Catalog concurrency integration test requires dedicated 'identity_test'")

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
        )
    )
    app.state.engine = engine
    app.state.session_factory = factory

    suffix = uuid4().hex
    user_id, product_id, variant_id, company_id, party_id = (uuid4() for _ in range(5))
    email = f"publication-{suffix}@example.test"
    async with factory() as session:
        session.add(Party(id=party_id, party_type="company", display_name=f"Party {suffix}"))
        await session.flush()
        session.add(Company(id=company_id, party_id=party_id, name=f"Company {suffix}"))
        await session.flush()
        role = await session.scalar(select(Role).where(Role.name == "owner"))
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        elif not role.is_system:
            pytest.fail("Dedicated test database has a non-system owner role")
        session.add_all(
            [
                User(
                    id=user_id,
                    email=email,
                    password_hash=hash_password("integration-test-password"),
                    is_active=True,
                ),
                UserRole(user_id=user_id, role_id=role.id, scope_type="global"),
                CatalogProduct(
                    id=product_id, name=f"Publication {suffix}", product_type="sellable"
                ),
                CatalogVariant(
                    id=variant_id, product_id=product_id, sku=f"pub-{suffix}", name="Variant"
                ),
            ]
        )
        await session.commit()

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        try:
            login = await client.post(
                "/api/v1/auth/login",
                json={"email": email, "password": "integration-test-password"},
            )
            assert login.status_code == 200
            client.headers.update({"Authorization": f"Bearer {login.json()['access_token']}"})
            yield client, factory, variant_id, company_id
        finally:
            async with factory() as session:
                # Clean up only rows created by this fixture.
                publication = await session.scalar(
                    select(ChannelProduct).where(
                        ChannelProduct.variant_id == variant_id,
                        ChannelProduct.company_id == company_id,
                    )
                )
                if publication is not None:
                    await session.delete(publication)
                variant = await session.get(CatalogVariant, variant_id)
                if variant is not None:
                    await session.delete(variant)
                product = await session.get(CatalogProduct, product_id)
                if product is not None:
                    await session.delete(product)
                assignment = await session.scalar(
                    select(UserRole).where(UserRole.user_id == user_id)
                )
                if assignment is not None:
                    await session.delete(assignment)
                auth_sessions = (
                    await session.scalars(select(AuthSession).where(AuthSession.user_id == user_id))
                ).all()
                for auth_session in auth_sessions:
                    await session.delete(auth_session)
                user = await session.get(User, user_id)
                if user is not None:
                    await session.delete(user)
                company = await session.get(Company, company_id)
                if company is not None:
                    await session.delete(company)
                party = await session.get(Party, party_id)
                if party is not None:
                    await session.delete(party)
                await session.commit()
            await engine.dispose()


async def test_concurrent_publication_creates_one_committed_record(
    publication_api: tuple[AsyncClient, async_sessionmaker[AsyncSession], object, object],
) -> None:
    client, factory, variant_id, company_id = publication_api
    path = f"/api/v1/catalog/variants/{variant_id}/publication"
    payload = {"company_id": str(company_id), "channel": "pos", "is_published": True}

    responses = await asyncio.wait_for(
        asyncio.gather(
            client.put(path, json=payload),
            client.put(path, json=payload),
        ),
        timeout=10,
    )

    assert [response.status_code for response in responses] == [200, 200]
    async with factory() as session:
        records = (
            await session.scalars(
                select(ChannelProduct).where(
                    ChannelProduct.variant_id == variant_id,
                    ChannelProduct.company_id == company_id,
                    ChannelProduct.channel == "pos",
                )
            )
        ).all()
        assert len(records) == 1
        assert records[0].is_published is True
        committed_count = await session.scalar(
            select(func.count())
            .select_from(ChannelProduct)
            .where(
                ChannelProduct.variant_id == variant_id,
                ChannelProduct.company_id == company_id,
                ChannelProduct.channel == "pos",
            )
        )
        assert committed_count == 1
