"""PostgreSQL-backed HTTP tests for private catalog product media."""

from __future__ import annotations

from collections.abc import AsyncIterator
from io import BytesIO
from uuid import UUID, uuid4

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import Role, User, UserRole
from app.modules.catalog.models import CatalogProduct, CatalogProductMedia
from app.modules.identity.security import hash_password

pytestmark = pytest.mark.integration


@pytest.fixture
async def catalog_media_http() -> (
    AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession], dict[str, str]]]
):
    import os

    from app.main import create_app

    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail("Catalog media tests require the dedicated 'identity_test' database")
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
                f"TRUNCATE TABLE {', '.join(table_names)}, "
                "login_rate_limits RESTART IDENTITY CASCADE"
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
    client = AsyncClient(transport=ASGITransport(app=app), base_url="http://test")
    await client.__aenter__()
    email = f"media-{uuid4()}@example.test"
    async with factory() as session:
        user = User(email=email, password_hash=hash_password("media-test-password"), is_active=True)
        session.add(user)
        role = await session.scalar(select(Role).where(Role.name == "owner"))
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
    login = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": "media-test-password"}
    )
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    async with factory() as session:
        product = CatalogProduct(name="Media product", product_type="physical")
        session.add(product)
        await session.commit()
        product_id = product.id
    try:
        yield client, factory, {**headers, "product_id": str(product_id)}
    finally:
        await client.__aexit__(None, None, None)
        await engine.dispose()


def _png() -> bytes:
    from PIL import Image

    image = Image.new("RGB", (3, 2), "red")
    output = BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


async def test_media_upload_list_content_and_soft_delete(
    catalog_media_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], dict[str, str]],
) -> None:
    client, factory, context = catalog_media_http
    path = f"/api/v1/catalog/products/{context['product_id']}/media"
    upload = await client.post(
        path, content=_png(), headers={**context, "Content-Type": "image/png"}
    )
    assert upload.status_code == 201, upload.text
    media = upload.json()
    assert set(media) == {"id", "content_type"}
    assert media["content_type"] == "image/png"
    assert (await client.get(path, headers=context)).json() == [media]

    content = await client.get(f"{path}/{media['id']}/content", headers=context)
    assert content.status_code == 200
    assert content.content.startswith(b"\x89PNG\r\n\x1a\n")
    assert content.headers["cache-control"] == "no-store"
    assert content.headers["x-content-type-options"] == "nosniff"
    assert content.headers["content-type"] == "image/png"

    assert (await client.delete(f"{path}/{media['id']}", headers=context)).status_code == 204
    assert (await client.get(path, headers=context)).json() == []
    assert (await client.get(f"{path}/{media['id']}/content", headers=context)).status_code == 404
    async with factory() as session:
        stored = await session.get(CatalogProductMedia, UUID(media["id"]))
        assert stored is not None and stored.deleted_at is not None


async def test_media_rejects_mime_mismatch_invalid_or_oversized_images(
    catalog_media_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], dict[str, str]],
) -> None:
    client, _, context = catalog_media_http
    path = f"/api/v1/catalog/products/{context['product_id']}/media"
    assert (
        await client.post(path, content=_png(), headers={**context, "Content-Type": "image/jpeg"})
    ).status_code == 415
    assert (
        await client.post(
            path, content=b"not an image", headers={**context, "Content-Type": "image/png"}
        )
    ).status_code == 422
    assert (
        await client.post(
            path,
            content=b"x" * (5 * 1024 * 1024 + 1),
            headers={**context, "Content-Type": "image/png"},
        )
    ).status_code == 413


async def test_media_endpoints_require_global_owner_and_scope_to_product(
    catalog_media_http: tuple[AsyncClient, async_sessionmaker[AsyncSession], dict[str, str]],
) -> None:
    client, factory, context = catalog_media_http
    product_id = UUID(context["product_id"])
    path = f"/api/v1/catalog/products/{product_id}/media"
    no_owner = await client.post(path, content=_png(), headers={"Content-Type": "image/png"})
    assert no_owner.status_code == 401
    upload = await client.post(
        path, content=_png(), headers={**context, "Content-Type": "image/png"}
    )
    media_id = upload.json()["id"]
    other_product = uuid4()
    async with factory() as session:
        session.add(CatalogProduct(id=other_product, name="Other", product_type="physical"))
        await session.commit()
    other_path = f"/api/v1/catalog/products/{other_product}/media/{media_id}"
    assert (await client.delete(other_path, headers=context)).status_code == 404
    assert (await client.get(f"{other_path}/content", headers=context)).status_code == 404
