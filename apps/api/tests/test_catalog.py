"""Catalog boundary validation tests."""

from __future__ import annotations

import asyncio
import os
from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError
from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine

from app.modules.catalog.router import (
    CatalogDefinitionInput,
    CatalogDefinitionPatch,
    PriceInput,
    ProductInput,
    ProductPatch,
    VariantPatch,
)


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_product_detail_is_owner_only_and_matches_listing_soft_delete_semantics() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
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
    suffix = str(uuid4())
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            elif not role.is_system:
                pytest.skip("The database has an unprotected owner role")
            owner = User(
                email=f"catalog-detail-owner-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            ordinary = User(
                email=f"catalog-detail-user-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            inactive = CatalogProduct(
                name="Inactive detail",
                description="Still visible",
                product_type="sellable",
                is_active=False,
            )
            deleted = CatalogProduct(
                name="Deleted detail", product_type="physical", deleted_at=datetime.now(UTC)
            )
            session.add_all([owner, ordinary, inactive, deleted])
            await session.flush()
            session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
            await session.commit()
            product_id, deleted_id = str(inactive.id), str(deleted.id)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            url = f"/api/v1/catalog/products/{product_id}"
            assert (await client.get(url)).status_code == 401
            user_login = await client.post(
                "/api/v1/auth/login",
                json={"email": ordinary.email, "password": "integration-test-password"},
            )
            user_auth = {"Authorization": f"Bearer {user_login.json()['access_token']}"}
            assert (await client.get(url, headers=user_auth)).status_code == 403
            owner_login = await client.post(
                "/api/v1/auth/login",
                json={"email": owner.email, "password": "integration-test-password"},
            )
            owner_auth = {"Authorization": f"Bearer {owner_login.json()['access_token']}"}
            detail = await client.get(url, headers=owner_auth)
            deleted_response = await client.get(
                f"/api/v1/catalog/products/{deleted_id}", headers=owner_auth
            )
            missing_response = await client.get(
                f"/api/v1/catalog/products/{uuid4()}", headers=owner_auth
            )

        assert detail.status_code == 200
        assert detail.json() == {
            "id": product_id,
            "name": "Inactive detail",
            "description": "Still visible",
            "product_type": "sellable",
            "is_active": False,
        }
        assert deleted_response.status_code == 404
        assert missing_response.status_code == 404
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_catalog_denies_non_system_owner_role_over_http() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import AuthSession, Role, User, UserRole
    from app.main import create_app
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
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
    email = f"catalog-non-system-owner-{uuid4()}@example.test"
    created_role_id = None
    created_user_id = None
    existing_role_id = None
    existing_role_was_system = None
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=False)
                session.add(role)
                await session.flush()
                created_role_id = role.id
            else:
                existing_role_id = role.id
                existing_role_was_system = role.is_system
                role.is_system = False
            user = User(email=email, password_hash=hash_password("integration-test-password"))
            session.add(user)
            await session.flush()
            created_user_id = user.id
            session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
            await session.commit()

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post(
                "/api/v1/auth/login", json={"email": email, "password": "integration-test-password"}
            )
            assert login.status_code == 200
            response = await client.get(
                "/api/v1/catalog/products",
                headers={"Authorization": f"Bearer {login.json()['access_token']}"},
            )
            assert response.status_code == 403
    finally:
        async with factory() as session:
            if created_user_id is not None:
                await session.execute(delete(UserRole).where(UserRole.user_id == created_user_id))
                await session.execute(
                    delete(AuthSession).where(AuthSession.user_id == created_user_id)
                )
            if created_user_id is not None:
                user = await session.get(User, created_user_id)
                if user is not None:
                    await session.delete(user)
            if created_role_id is not None:
                role = await session.get(Role, created_role_id)
                if role is not None:
                    await session.delete(role)
            elif existing_role_id is not None:
                role = await session.get(Role, existing_role_id)
                if role is not None:
                    role.is_system = existing_role_was_system
            await session.commit()
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_product_variant_listing_is_owner_only_and_omits_internal_fields() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from app.core.config import Environment, Settings
    from app.db.models import Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    from tests.test_migrations import _alembic_config

    command.upgrade(_alembic_config(database_url), "head")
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
    suffix = str(uuid4())
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            elif not role.is_system:
                pytest.skip("The database has an unprotected owner role")
            owner = User(
                email=f"variant-owner-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            ordinary = User(
                email=f"variant-user-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            product = CatalogProduct(name="HTTP variants", product_type="sellable")
            session.add_all([owner, ordinary, product])
            await session.flush()
            variant = CatalogVariant(product_id=product.id, sku=f"SKU-{suffix}", name="Blue")
            session.add_all(
                [variant, UserRole(user_id=owner.id, role_id=role.id, scope_type="global")]
            )
            await session.commit()
            product_id, variant_id = str(product.id), str(variant.id)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            url = f"/api/v1/catalog/products/{product_id}/variants"
            assert (await client.get(url)).status_code == 401
            user_login = await client.post(
                "/api/v1/auth/login",
                json={"email": ordinary.email, "password": "integration-test-password"},
            )
            user_auth = {"Authorization": f"Bearer {user_login.json()['access_token']}"}
            assert (await client.get(url, headers=user_auth)).status_code == 403
            owner_login = await client.post(
                "/api/v1/auth/login",
                json={"email": owner.email, "password": "integration-test-password"},
            )
            owner_auth = {"Authorization": f"Bearer {owner_login.json()['access_token']}"}
            response = await client.get(url, headers=owner_auth)

        assert response.status_code == 200
        body = response.json()
        assert body["total"] == 1
        assert body["data"] == [
            {
                "id": variant_id,
                "product_id": product_id,
                "sku": f"SKU-{suffix}",
                "name": "Blue",
                "is_active": True,
            }
        ]
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_catalog_patch_and_soft_delete_preserve_variant_history_over_http() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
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
    suffix = str(uuid4())
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            owner = User(
                email=f"catalog-patch-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            product = CatalogProduct(name="Before", product_type="sellable")
            session.add_all([owner, product])
            await session.flush()
            variant = CatalogVariant(product_id=product.id, sku=f"PATCH-{suffix}", name="Before")
            session.add_all(
                [variant, UserRole(user_id=owner.id, role_id=role.id, scope_type="global")]
            )
            await session.commit()
            product_id, variant_id = str(product.id), str(variant.id)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post(
                "/api/v1/auth/login",
                json={"email": owner.email, "password": "integration-test-password"},
            )
            auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
            product_patch = await client.patch(
                f"/api/v1/catalog/products/{product_id}",
                json={"name": "After"},
                headers=auth,
            )
            variant_patch = await client.patch(
                f"/api/v1/catalog/variants/{variant_id}",
                json={"sku": f"PATCHED-{suffix}", "is_active": False},
                headers=auth,
            )
            deleted = await client.delete(f"/api/v1/catalog/variants/{variant_id}", headers=auth)
            duplicate = await client.post(
                f"/api/v1/catalog/products/{product_id}/variants",
                json={"sku": f"PATCHED-{suffix}", "name": "Duplicate"},
                headers=auth,
            )

        assert product_patch.status_code == 200
        assert product_patch.json()["name"] == "After"
        assert variant_patch.status_code == 200
        assert variant_patch.json()["is_active"] is False
        assert duplicate.status_code == 409
        assert deleted.status_code == 204
        async with factory() as session:
            stored = await session.get(CatalogVariant, variant_id)
            assert stored is not None
            assert stored.deleted_at is not None
            assert stored.is_active is False
            assert stored.sku == f"PATCHED-{suffix}"
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_variant_cannot_be_activated_when_parent_is_inactive_or_deleted() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogProduct, CatalogVariant
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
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
    suffix = str(uuid4())
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            owner = User(
                email=f"catalog-parent-state-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            inactive = CatalogProduct(name="Inactive", product_type="sellable", is_active=False)
            deleted = CatalogProduct(
                name="Deleted",
                product_type="sellable",
                is_active=False,
                deleted_at=datetime.now(UTC),
            )
            session.add_all([owner, inactive, deleted])
            await session.flush()
            variants = [
                CatalogVariant(
                    product_id=inactive.id,
                    sku=f"INACTIVE-{suffix}",
                    name="Variant",
                    is_active=False,
                ),
                CatalogVariant(
                    product_id=deleted.id, sku=f"DELETED-{suffix}", name="Variant", is_active=False
                ),
            ]
            session.add_all(variants)
            session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
            await session.commit()
            variant_ids = [str(variant.id) for variant in variants]

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post(
                "/api/v1/auth/login",
                json={"email": owner.email, "password": "integration-test-password"},
            )
            auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
            responses = [
                await client.patch(
                    f"/api/v1/catalog/variants/{variant_id}",
                    json={"is_active": True},
                    headers=auth,
                )
                for variant_id in variant_ids
            ]

        assert [response.status_code for response in responses] == [409, 409]
        async with factory() as session:
            stored = [await session.get(CatalogVariant, variant_id) for variant_id in variant_ids]
            assert all(variant is not None and not variant.is_active for variant in stored)
    finally:
        await engine.dispose()


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_product_category_association_is_idempotent_and_paginates() -> None:
    from alembic import command
    from httpx import ASGITransport, AsyncClient
    from sqlalchemy.ext.asyncio import async_sessionmaker
    from tests.test_migrations import _alembic_config

    from app.core.config import Environment, Settings
    from app.db.models import Role, User, UserRole
    from app.main import create_app
    from app.modules.catalog.models import CatalogCategory, CatalogProduct
    from app.modules.identity.security import hash_password

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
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
    suffix = str(uuid4())
    try:
        async with factory() as session:
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            if role is None:
                role = Role(name="owner", is_system=True)
                session.add(role)
                await session.flush()
            owner = User(
                email=f"category-link-{suffix}@example.test",
                password_hash=hash_password("integration-test-password"),
            )
            product = CatalogProduct(name="Linked product", product_type="sellable")
            categories = [CatalogCategory(name=f"Category {index}") for index in range(2)]
            inactive_category = CatalogCategory(name="Inactive category", is_active=False)
            racing_category = CatalogCategory(name="Racing category")
            session.add_all([owner, product, *categories, inactive_category, racing_category])
            await session.flush()
            session.add(UserRole(user_id=owner.id, role_id=role.id, scope_type="global"))
            await session.commit()
            product_id = str(product.id)
            category_ids = [str(category.id) for category in categories]
            inactive_category_id = str(inactive_category.id)
            racing_category_id = str(racing_category.id)

        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            login = await client.post(
                "/api/v1/auth/login",
                json={"email": owner.email, "password": "integration-test-password"},
            )
            auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
            race_put, race_deactivate = await asyncio.wait_for(
                asyncio.gather(
                    client.put(
                        f"/api/v1/catalog/products/{product_id}/categories/{racing_category_id}",
                        headers=auth,
                    ),
                    client.patch(
                        f"/api/v1/catalog/categories/{racing_category_id}",
                        json={"is_active": False},
                        headers=auth,
                    ),
                ),
                timeout=10,
            )
            assert race_put.status_code in {200, 404}
            assert race_deactivate.status_code == 200
            url = f"/api/v1/catalog/products/{product_id}/categories/{category_ids[0]}"
            assert (await client.put(url, headers=auth)).status_code == 200
            assert (await client.put(url, headers=auth)).status_code == 200
            assert (
                await client.put(
                    f"/api/v1/catalog/products/{product_id}/categories/{category_ids[1]}",
                    headers=auth,
                )
            ).status_code == 200
            assert (
                await client.put(
                    f"/api/v1/catalog/products/{product_id}/categories/{inactive_category_id}",
                    headers=auth,
                )
            ).status_code == 404
            listing = await client.get(
                f"/api/v1/catalog/products/{product_id}/categories?page=1&page_size=1", headers=auth
            )
            await client.patch(
                f"/api/v1/catalog/categories/{category_ids[1]}",
                json={"is_active": False},
                headers=auth,
            )
            inactive_listing = await client.get(
                f"/api/v1/catalog/products/{product_id}/categories?page=1&page_size=10",
                headers=auth,
            )
            race_listing = await client.get(
                f"/api/v1/catalog/products/{product_id}/categories?page=1&page_size=10",
                headers=auth,
            )
            race_disassociated = await client.delete(
                f"/api/v1/catalog/products/{product_id}/categories/{racing_category_id}",
                headers=auth,
            )
            removed_inactive = await client.delete(
                f"/api/v1/catalog/products/{product_id}/categories/{category_ids[1]}", headers=auth
            )
            removed = await client.delete(url, headers=auth)

        assert listing.status_code == 200
        assert listing.json()["total"] == 2
        assert len(listing.json()["data"]) == 1
        assert inactive_listing.json()["total"] == 1
        assert len(inactive_listing.json()["data"]) == 1
        assert race_listing.json()["total"] == 1
        assert race_disassociated.status_code == 204
        assert removed_inactive.status_code == 204
        assert removed.status_code == 204
        async with factory() as session:
            from app.modules.catalog.models import CatalogProductCategory

            count = await session.scalar(select(func.count()).select_from(CatalogProductCategory))
            assert count == 0
    finally:
        await engine.dispose()


def test_price_is_decimal_and_rejects_negative_values() -> None:
    price = PriceInput(
        company_id="cebb80bb-ff89-49af-9a2f-3ec258eb1b7e", channel="pos", amount="15.25"
    )
    assert price.amount == Decimal("15.25")
    with pytest.raises(ValidationError):
        PriceInput(company_id="cebb80bb-ff89-49af-9a2f-3ec258eb1b7e", channel="pos", amount="-1")


def test_product_rejects_undefined_type() -> None:
    with pytest.raises(ValidationError):
        ProductInput(name="A", product_type="customizable")


def test_catalog_patches_accept_only_partial_valid_fields() -> None:
    assert ProductPatch(name="Renamed").model_dump(exclude_unset=True) == {"name": "Renamed"}
    assert VariantPatch(is_active=False).model_dump(exclude_unset=True) == {"is_active": False}
    with pytest.raises(ValidationError):
        ProductPatch(name="")
    with pytest.raises(ValidationError):
        VariantPatch(sku="")


def test_category_and_attribute_inputs_validate_and_reject_unknown_semantics() -> None:
    assert CatalogDefinitionInput(name="Color", description="Visible color").name == "Color"
    assert CatalogDefinitionPatch(is_active=False).model_dump(exclude_unset=True) == {
        "is_active": False
    }
    with pytest.raises(ValidationError):
        CatalogDefinitionInput(name="")
    with pytest.raises(ValidationError):
        CatalogDefinitionInput(name="Color", value_type="text")
    with pytest.raises(ValidationError):
        CatalogDefinitionPatch(name=None)


def test_price_rejects_timezone_naive_vigency() -> None:
    with pytest.raises(ValidationError):
        PriceInput(
            company_id="cebb80bb-ff89-49af-9a2f-3ec258eb1b7e",
            channel="pos",
            amount="1",
            valid_from="2026-11-30T12:00:00",
        )


@pytest.mark.integration
@pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"), reason="TEST_DATABASE_URL is not configured"
)
async def test_postgres_enforces_unique_sku_and_company_channel_price_isolation() -> None:
    from alembic import command
    from tests.test_migrations import _alembic_config

    database_url = os.environ["TEST_DATABASE_URL"]
    command.upgrade(_alembic_config(database_url), "head")
    engine = create_async_engine(database_url)
    ids = [uuid4() for _ in range(8)]
    party_a, party_b, company_a, company_b, user_id, product_id, variant_id, price_id = ids
    suffix = str(uuid4())
    try:
        async with engine.begin() as connection:
            await connection.execute(
                text(
                    "INSERT INTO parties (id, party_type, display_name) "
                    "VALUES (:a, 'company', 'A'), (:b, 'company', 'B')"
                ),
                {"a": party_a, "b": party_b},
            )
            await connection.execute(
                text(
                    "INSERT INTO companies (id, party_id, name) "
                    "VALUES (:a, :pa, 'A'), (:b, :pb, 'B')"
                ),
                {"a": company_a, "pa": party_a, "b": company_b, "pb": party_b},
            )
            await connection.execute(
                text(
                    "INSERT INTO users (id, email, password_hash, is_active) "
                    "VALUES (:id, :email, 'unused', true)"
                ),
                {"id": user_id, "email": f"{suffix}@example.test"},
            )
            await connection.execute(
                text(
                    "INSERT INTO catalog_products (id, name, product_type, is_active) "
                    "VALUES (:id, 'Test', 'sellable', true)"
                ),
                {"id": product_id},
            )
            await connection.execute(
                text(
                    "INSERT INTO catalog_variants (id, product_id, sku, name, is_active) "
                    "VALUES (:id, :product, :sku, 'Test variant', true)"
                ),
                {"id": variant_id, "product": product_id, "sku": suffix},
            )
            duplicate = await connection.begin_nested()
            with pytest.raises(IntegrityError):
                await connection.execute(
                    text(
                        "INSERT INTO catalog_variants (id, product_id, sku, name, is_active) "
                        "VALUES (:id, :product, :sku, 'Duplicate', true)"
                    ),
                    {"id": uuid4(), "product": product_id, "sku": suffix},
                )
            await duplicate.rollback()
            await connection.execute(
                text(
                    "INSERT INTO channel_prices "
                    "(id, variant_id, company_id, channel, amount, currency, changed_by) "
                    "VALUES (:id, :variant, :company_a, 'pos', 10.25, 'COP', :user), "
                    "(:id_b, :variant, :company_b, 'pos', 20.50, 'COP', :user)"
                ),
                {
                    "id": price_id,
                    "id_b": uuid4(),
                    "variant": variant_id,
                    "company_a": company_a,
                    "company_b": company_b,
                    "user": user_id,
                },
            )
            result = await connection.execute(
                text(
                    "SELECT company_id, amount FROM channel_prices "
                    "WHERE variant_id=:variant ORDER BY amount"
                ),
                {"variant": variant_id},
            )
            assert result.fetchall() == [
                (company_a, Decimal("10.25")),
                (company_b, Decimal("20.50")),
            ]
    finally:
        await engine.dispose()
