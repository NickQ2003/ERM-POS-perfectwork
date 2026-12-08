"""HTTP integration coverage for identity and database-backed RBAC."""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import os
import threading
import time
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import delete, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import Environment, Settings
from app.db import models as _models  # noqa: F401
from app.db.base import Base
from app.db.models import (
    AuthSession,
    Company,
    EntityCreationAudit,
    IdempotencyKey,
    OperationAuditEvent,
    Party,
    Permission,
    PosAssignment,
    PosSite,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.main import create_app
from app.modules.bom import models as _bom_models  # noqa: F401
from app.modules.bom.models import BomComponent, BomVersion
from app.modules.catalog import models as _catalog_models  # noqa: F401
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.identity import router as identity_router
from app.modules.identity.security import hash_password, token_digest
from app.modules.inventory import models as _inventory_models  # noqa: F401
from app.modules.inventory.models import InventoryMovement
from app.modules.orders import models as _order_models  # noqa: F401
from app.modules.orders.models import Order, OrderItem

pytestmark = pytest.mark.integration


@pytest.fixture
async def identity_app() -> AsyncIterator[tuple[FastAPI, async_sessionmaker[AsyncSession]]]:
    database_url = os.getenv("TEST_DATABASE_URL", "")
    if not database_url:
        pytest.skip("TEST_DATABASE_URL is not configured")
    if make_url(database_url).database != "identity_test":
        pytest.fail(
            "Identity HTTP integration tests require the dedicated 'identity_test' database"
        )

    engine = create_async_engine(database_url)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    from alembic import command
    from alembic.config import Config

    alembic_config = Config("alembic.ini")
    alembic_config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(alembic_config, "head")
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
    try:
        yield app, factory
    finally:
        await engine.dispose()


@pytest.fixture
async def identity_http(
    identity_app: tuple[FastAPI, async_sessionmaker[AsyncSession]],
) -> AsyncIterator[tuple[AsyncClient, async_sessionmaker[AsyncSession]]]:
    app, factory = identity_app
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client, factory


async def _create_user(
    factory: async_sessionmaker[AsyncSession], email: str, password: str
) -> User:
    async with factory() as session:
        user = User(email=email, password_hash=hash_password(password), is_active=True)
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user


async def test_login_me_and_logout_revoke_token(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    email = f"login-{uuid4()}@example.test"
    password = "integration-test-password"
    await _create_user(factory, email, password)

    login = await client.post(
        "/api/v1/auth/login", json={"email": email.upper(), "password": password}
    )
    assert login.status_code == 200
    payload = login.json()
    assert payload["user"]["email"] == email
    assert payload["token_type"] == "bearer"
    token = payload["access_token"]

    auth = {"Authorization": f"Bearer {token}"}
    me = await client.get("/api/v1/auth/me", headers=auth)
    assert me.status_code == 200
    assert me.json()["id"] == payload["user"]["id"]

    logout = await client.post("/api/v1/auth/logout", headers=auth)
    assert logout.status_code == 204
    assert (await client.get("/api/v1/auth/me", headers=auth)).status_code == 401


async def test_login_does_not_return_success_when_session_cannot_commit(
    identity_app: tuple[FastAPI, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app, factory = identity_app
    email = "immediate-login@example.test"
    password = "integration-test-password"
    user = await _create_user(factory, email, password)
    token = "known-token-for-test"
    async with factory() as session:
        session.add(
            AuthSession(
                user_id=user.id,
                token_hash=token_digest(token),
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
        await session.commit()

    monkeypatch.setattr(identity_router, "new_session_token", lambda: token)
    async with AsyncClient(
        transport=ASGITransport(app=app, raise_app_exceptions=False), base_url="http://test"
    ) as browser:
        login = await browser.post(
            "/api/v1/auth/login", json={"email": email, "password": password}
        )

    assert login.status_code == 500
    assert "access_token" not in login.json()


async def test_pos_login_is_site_scoped_and_session_is_revoked_with_assignment(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    user = await _create_user(factory, f"pos-{uuid4()}@example.test", "integration-test-password")
    async with factory() as session:
        party = Party(party_type="company", display_name="POS company")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name="POS company")
        session.add(company)
        await session.flush()
        site = PosSite(company_id=company.id, name="Sede Norte", is_active=True)
        other = PosSite(company_id=company.id, name="Sede Sur", is_active=True)
        session.add_all([site, other])
        await session.flush()
        assignment = PosAssignment(
            user_id=user.id, site_id=site.id, profile="cajero", is_active=True
        )
        session.add(assignment)
        await session.commit()
        site_id, assignment_id = site.id, assignment.id

    sites = await client.get("/api/v1/pos/sites")
    assert sites.status_code == 200
    assert sites.json() == [
        {"id": str(site_id), "name": "Sede Norte"},
        {"id": str(other.id), "name": "Sede Sur"},
    ]
    denied = await client.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": str(other.id),
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    assert denied.status_code == 401
    async with factory() as session:
        session.add(
            PosAssignment(user_id=user.id, site_id=other.id, profile="supervisor", is_active=True)
        )
        await session.commit()
    other_login = await client.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": str(other.id),
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    assert other_login.status_code == 200
    assert other_login.json()["profile"] == "supervisor"
    assert other_login.json()["site"]["id"] == str(other.id)
    login = await client.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": str(site_id),
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    assert login.status_code == 200
    result = login.json()
    assert set(result) == {"access_token", "expires_at", "site", "profile"}
    assert result["site"] == {"id": str(site_id), "name": "Sede Norte"}
    assert result["profile"] == "cajero"
    headers = {"Authorization": f"Bearer {result['access_token']}"}
    assert (await client.get("/api/v1/pos/auth/me", headers=headers)).json() == {
        "site": result["site"],
        "profile": "cajero",
    }
    assert (await client.get("/api/v1/auth/me", headers=headers)).status_code == 401
    logout = await client.post("/api/v1/pos/auth/logout", headers=headers)
    assert logout.status_code == 204
    assert (await client.get("/api/v1/pos/auth/me", headers=headers)).status_code == 401
    login = await client.post(
        "/api/v1/pos/auth/login",
        json={
            "site_id": str(site_id),
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    async with factory() as session:
        stored = await session.get(PosAssignment, assignment_id)
        assert stored is not None
        stored.is_active = False
        await session.commit()
    assert (await client.get("/api/v1/pos/auth/me", headers=headers)).status_code == 401


async def test_login_rejects_bad_credentials_and_inactive_user(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.identity import router as identity_router
    from app.modules.identity.security import DUMMY_PASSWORD_HASH

    client, factory = identity_http
    email = f"inactive-{uuid4()}@example.test"
    user = await _create_user(factory, email, "integration-test-password")
    active_user = await _create_user(
        factory, f"active-{uuid4()}@example.test", "active-test-password"
    )
    async with factory() as session:
        stored_user = await session.get(User, user.id)
        assert stored_user is not None
        stored_user.is_active = False
        await session.commit()

    verification_hashes: list[str] = []
    original_verify_password = identity_router.verify_password

    def record_verification(password: str, encoded: str) -> bool:
        verification_hashes.append(encoded)
        return original_verify_password(password, encoded)

    monkeypatch.setattr(identity_router, "verify_password", record_verification)
    responses = []
    for credentials in (
        {"email": active_user.email, "password": "wrong-password"},
        {"email": email, "password": "integration-test-password"},
        {"email": email, "password": "wrong-password"},
        {"email": f"missing-{uuid4()}@example.test", "password": "password"},
    ):
        response = await client.post("/api/v1/auth/login", json=credentials)
        assert response.status_code == 401
        responses.append(response)

    assert responses[1].json()["error"]["message"] == responses[3].json()["error"]["message"]
    assert verification_hashes == [
        active_user.password_hash,
        DUMMY_PASSWORD_HASH,
        DUMMY_PASSWORD_HASH,
        DUMMY_PASSWORD_HASH,
    ]
    assert user.password_hash not in verification_hashes


async def test_blocked_password_verification_does_not_block_health(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.modules.identity import router as identity_router

    client, factory = identity_http
    email = f"responsive-{uuid4()}@example.test"
    password = "integration-test-password"
    await _create_user(factory, email, password)
    entered_worker = threading.Event()
    release_worker = threading.Event()
    original_verify = identity_router.verify_password

    def blocked_verify(candidate: str, encoded: str) -> bool:
        entered_worker.set()
        if not release_worker.wait(timeout=10):
            raise AssertionError("test did not release password verification")
        return original_verify(candidate, encoded)

    monkeypatch.setattr(identity_router, "verify_password", blocked_verify)
    login_task = asyncio.create_task(
        client.post("/api/v1/auth/login", json={"email": email, "password": password})
    )
    try:
        assert await asyncio.to_thread(entered_worker.wait, 5), "verification did not start"
        health = await asyncio.wait_for(client.get("/health"), timeout=2)
        assert health.status_code == 200
    finally:
        release_worker.set()
    assert (await login_task).status_code == 200


async def test_login_rate_limit_is_shared_across_app_instances_and_hides_account_state(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    email = f"limited-{uuid4()}@example.test"
    await _create_user(factory, email, "integration-test-password")
    settings = Settings(
        environment=Environment.test,
        database_url=os.environ["TEST_DATABASE_URL"],
        login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        login_rate_limit_account_attempts=2,
    )
    second_app = create_app(settings)
    second_app.state.session_factory = factory
    second = AsyncClient(transport=ASGITransport(app=second_app), base_url="http://test")
    try:
        responses = await asyncio.gather(
            client.post("/api/v1/auth/login", json={"email": email, "password": "wrong"}),
            second.post("/api/v1/auth/login", json={"email": email, "password": "wrong"}),
            client.post("/api/v1/auth/login", json={"email": email, "password": "wrong"}),
        )
    finally:
        await second.aclose()
    assert [response.status_code for response in responses] == [401, 401, 401]
    assert len({response.json()["error"]["message"] for response in responses}) == 1
    async with factory() as session:
        attempts = await session.scalar(
            text(
                "SELECT attempts FROM login_rate_limits "
                "WHERE scope = 'account' AND key_hash = :key_hash"
            ),
            {
                "key_hash": hmac.new(
                    b"integration-test-rate-limit-secret-32-bytes",
                    email.encode("utf-8"),
                    hashlib.sha256,
                ).hexdigest()
            },
        )
    assert attempts == 3


async def test_users_endpoint_enforces_role_permission(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    email = f"rbac-{uuid4()}@example.test"
    user = await _create_user(factory, email, "integration-test-password")
    async with factory() as session:
        role = Role(name=f"reader-{uuid4().hex[:12]}", is_system=False)
        permission = Permission(resource="users", action="read")
        session.add_all([role, permission])
        await session.flush()
        session.add_all(
            [
                UserRole(user_id=user.id, role_id=role.id, scope_type="global"),
                RolePermission(
                    role_id=role.id,
                    permission_id=permission.id,
                    scope_type="global",
                ),
            ]
        )
        await session.commit()

    denied = await client.get("/api/v1/users")
    assert denied.status_code == 401
    login = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": "integration-test-password"}
    )
    token = login.json()["access_token"]
    response = await client.get("/api/v1/users", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert any(item["email"] == email for item in response.json())


async def test_authenticated_user_without_permission_is_forbidden(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    email = f"no-permission-{uuid4()}@example.test"
    await _create_user(factory, email, "integration-test-password")
    login = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": "integration-test-password"}
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    response = await client.get("/api/v1/users", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 403


async def test_atomic_user_and_role_creation_are_owner_only_and_catalog_hides_delegation(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    delegate = await _create_user(
        factory, f"create-delegate-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        role = Role(name=f"creator-{uuid4().hex}", is_system=False)
        permissions = [
            Permission(resource="users", action="create"),
            Permission(resource="roles", action="create"),
            Permission(resource="users", action="read"),
            Permission(resource="roles", action="read"),
        ]
        session.add_all([role, *permissions])
        await session.flush()
        session.add_all(
            [
                UserRole(user_id=delegate.id, role_id=role.id, scope_type="global"),
                *[
                    RolePermission(
                        role_id=role.id, permission_id=permission.id, scope_type="global"
                    )
                    for permission in permissions
                ],
            ]
        )
        await session.commit()
        role_id = str(role.id)

    login = await client.post(
        "/api/v1/auth/login",
        json={"email": delegate.email, "password": "integration-test-password"},
    )
    delegate_auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
    user_create = await client.post(
        "/api/v1/users",
        headers=delegate_auth,
        json={
            "email": f"delegated-created-{uuid4()}@example.test",
            "password": "a-valid-password-123",
            "role_id": role_id,
        },
    )
    role_create = await client.post(
        "/api/v1/roles",
        headers=delegate_auth,
        json={"name": f"delegated-{uuid4().hex}", "permission_ids": []},
    )
    assert user_create.status_code == role_create.status_code == 403

    catalog = await client.get("/api/v1/permissions/catalog", headers=owner_auth)
    assert catalog.status_code == 200
    by_key = {(item["resource"], item["action"]): item for item in catalog.json()}
    assert by_key[("users", "read")]["assignable"] is True
    assert by_key[("roles", "read")]["assignable"] is True
    assert by_key[("users", "create")]["assignable"] is False
    assert by_key[("roles", "create")]["assignable"] is False

    created_user = await client.post(
        "/api/v1/users",
        headers=owner_auth,
        json={
            "email": f"atomic-created-{uuid4()}@example.test",
            "password": "a-valid-password-123",
            "role_id": role_id,
        },
    )
    assert created_user.status_code == 201
    async with factory() as session:
        assignment = await session.scalar(
            select(UserRole).where(UserRole.user_id == created_user.json()["id"])
        )
        assert assignment is not None and str(assignment.role_id) == role_id


async def _owner_auth(
    client: AsyncClient,
    factory: async_sessionmaker[AsyncSession],
    *,
    replace_owner: bool = False,
) -> dict[str, str]:
    user = await _create_user(factory, f"owner-{uuid4()}@example.test", "integration-test-password")
    async with factory() as session:
        role = await session.scalar(select(Role).where(Role.name == "owner"))
        if role is None:
            role = Role(name="owner", is_system=True)
            session.add(role)
            await session.flush()
        elif replace_owner:
            await session.execute(delete(UserRole).where(UserRole.role_id == role.id))
        session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
    response = await client.post(
        "/api/v1/auth/login",
        json={
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_owner_cannot_be_deactivated_as_last_active_owner(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    me = await client.get("/api/v1/auth/me", headers=auth)
    response = await client.patch(
        f"/api/v1/users/{me.json()['id']}", headers=auth, json={"is_active": False}
    )
    assert response.status_code == 409
    async with factory() as session:
        user = await session.get(User, me.json()["id"])
        assert user is not None and user.is_active


async def test_password_reset_revokes_only_target_users_sessions(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    target = await _create_user(factory, f"reset-{uuid4()}@example.test", "old-password-123")
    unrelated = await _create_user(factory, f"unrelated-{uuid4()}@example.test", "old-password-123")

    async def login(email: str) -> tuple[dict[str, str], str]:
        response = await client.post(
            "/api/v1/auth/login", json={"email": email, "password": "old-password-123"}
        )
        assert response.status_code == 200
        token = response.json()["access_token"]
        return {"Authorization": f"Bearer {token}"}, token

    target_auth_one, target_token_one = await login(target.email)
    target_auth_two, target_token_two = await login(target.email)
    unrelated_auth, _ = await login(unrelated.email)

    response = await client.patch(
        f"/api/v1/users/{target.id}", headers=owner_auth, json={"password": "new-password-123"}
    )
    assert response.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=target_auth_one)).status_code == 401
    assert (await client.get("/api/v1/auth/me", headers=target_auth_two)).status_code == 401
    assert (await client.get("/api/v1/auth/me", headers=unrelated_auth)).status_code == 200
    new_login = await client.post(
        "/api/v1/auth/login", json={"email": target.email, "password": "new-password-123"}
    )
    assert new_login.status_code == 200

    async with factory() as session:
        target_sessions = (
            await session.scalars(select(AuthSession).where(AuthSession.user_id == target.id))
        ).all()
        target_sessions_by_hash = {row.token_hash: row for row in target_sessions}
        assert target_sessions_by_hash[token_digest(target_token_one)].revoked_at is not None
        assert target_sessions_by_hash[token_digest(target_token_two)].revoked_at is not None
        new_token_hash = token_digest(new_login.json()["access_token"])
        assert target_sessions_by_hash[new_token_hash].revoked_at is None


async def test_own_password_change_revokes_bearer_after_current_request(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    identity = await client.get("/api/v1/auth/me", headers=owner_auth)
    response = await client.patch(
        f"/api/v1/users/{identity.json()['id']}",
        headers=owner_auth,
        json={"password": "new-owner-password-123"},
    )
    assert response.status_code == 200
    assert (await client.get("/api/v1/auth/me", headers=owner_auth)).status_code == 401
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": identity.json()["email"], "password": "new-owner-password-123"},
    )
    assert login.status_code == 200


async def test_rejected_password_reset_rolls_back_without_revoking_sessions(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    target = await _create_user(factory, f"rollback-{uuid4()}@example.test", "old-password-123")
    duplicate = await _create_user(factory, f"duplicate-{uuid4()}@example.test", "old-password-123")
    login = await client.post(
        "/api/v1/auth/login", json={"email": target.email, "password": "old-password-123"}
    )
    auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
    async with factory() as session:
        stored_before = await session.get(User, target.id)
        assert stored_before is not None
        old_hash = stored_before.password_hash

    response = await client.patch(
        f"/api/v1/users/{target.id}",
        headers=owner_auth,
        json={"email": duplicate.email, "password": "new-password-123"},
    )
    assert response.status_code == 409
    assert (await client.get("/api/v1/auth/me", headers=auth)).status_code == 200
    async with factory() as session:
        stored = await session.get(User, target.id)
        assert stored is not None and stored.password_hash == old_hash


async def test_password_reset_database_failure_rolls_back_hash_and_session_revocation(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    target = await _create_user(factory, f"db-rollback-{uuid4()}@example.test", "old-password-123")
    login = await client.post(
        "/api/v1/auth/login", json={"email": target.email, "password": "old-password-123"}
    )
    auth = {"Authorization": f"Bearer {login.json()['access_token']}"}

    async with factory() as session:
        await session.execute(
            text(
                "CREATE FUNCTION reject_auth_session_revocation() RETURNS trigger "
                "LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'forced rollback'; END $$"
            )
        )
        await session.execute(
            text(
                "CREATE TRIGGER reject_auth_session_revocation BEFORE UPDATE ON auth_sessions "
                "FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL) "
                "EXECUTE FUNCTION reject_auth_session_revocation()"
            )
        )
        await session.commit()

    try:
        with pytest.raises(DBAPIError):
            await client.patch(
                f"/api/v1/users/{target.id}",
                headers=owner_auth,
                json={"password": "new-password-123"},
            )
    finally:
        async with factory() as session:
            await session.execute(
                text("DROP TRIGGER reject_auth_session_revocation ON auth_sessions")
            )
            await session.execute(text("DROP FUNCTION reject_auth_session_revocation()"))
            await session.commit()

    assert (await client.get("/api/v1/auth/me", headers=auth)).status_code == 200
    old_password_login = await client.post(
        "/api/v1/auth/login", json={"email": target.email, "password": "old-password-123"}
    )
    assert old_password_login.status_code == 200
    new_password_login = await client.post(
        "/api/v1/auth/login", json={"email": target.email, "password": "new-password-123"}
    )
    assert new_password_login.status_code == 401


async def _wait_for_user_row_lock(
    factory: async_sessionmaker[AsyncSession], waiting_requests: int = 1
) -> None:
    """Wait until PostgreSQL confirms a concurrent HTTP request is blocked on a user lock."""
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        async with factory() as session:
            waiting = await session.scalar(
                text("""
                    SELECT count(*) >= :waiting_requests FROM pg_stat_activity
                        WHERE wait_event_type = 'Lock'
                          AND query ILIKE '%users%'
                          AND query ILIKE '%FOR UPDATE%'
                """).bindparams(waiting_requests=waiting_requests)
            )
        if waiting:
            return
        await asyncio.sleep(0)
    pytest.fail("concurrent HTTP request did not reach the PostgreSQL user-row lock")


async def test_login_waits_for_password_change_and_uses_committed_hash(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    user = await _create_user(factory, f"password-race-{uuid4()}@example.test", "old-password-123")

    owner_auth = await _owner_auth(client, factory)
    async with factory() as synchronizer:
        await synchronizer.execute(select(User).where(User.id == user.id).with_for_update())
        patch_task = asyncio.create_task(
            client.patch(
                f"/api/v1/users/{user.id}",
                headers=owner_auth,
                json={"password": "new-password-123"},
            )
        )
        try:
            await _wait_for_user_row_lock(factory)
            login_task = asyncio.create_task(
                client.post(
                    "/api/v1/auth/login",
                    json={"email": user.email, "password": "old-password-123"},
                )
            )
            await _wait_for_user_row_lock(factory, waiting_requests=2)
            await synchronizer.commit()
            patch_response, old_login = await asyncio.gather(patch_task, login_task)
        finally:
            if not patch_task.done():
                patch_task.cancel()
                await asyncio.gather(patch_task, return_exceptions=True)
            if "login_task" in locals() and not login_task.done():
                login_task.cancel()
                await asyncio.gather(login_task, return_exceptions=True)
    assert patch_response.status_code == 200

    assert old_login.status_code == 401
    new_login = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "new-password-123"}
    )
    assert new_login.status_code == 200
    async with factory() as session:
        rows = (
            await session.scalars(select(AuthSession).where(AuthSession.user_id == user.id))
        ).all()
        assert len(rows) == 1
        assert rows[0].revoked_at is None


async def test_login_waits_for_deactivation_and_reactivation_does_not_resurrect_session(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    user = await _create_user(factory, f"active-race-{uuid4()}@example.test", "valid-password-123")

    owner_auth = await _owner_auth(client, factory)
    async with factory() as synchronizer:
        await synchronizer.execute(select(User).where(User.id == user.id).with_for_update())
        patch_task = asyncio.create_task(
            client.patch(
                f"/api/v1/users/{user.id}",
                headers=owner_auth,
                json={"is_active": False},
            )
        )
        try:
            await _wait_for_user_row_lock(factory)
            login_task = asyncio.create_task(
                client.post(
                    "/api/v1/auth/login",
                    json={"email": user.email, "password": "valid-password-123"},
                )
            )
            await _wait_for_user_row_lock(factory, waiting_requests=2)
            await synchronizer.commit()
            patch_response, inactive_login = await asyncio.gather(patch_task, login_task)
        finally:
            if not patch_task.done():
                patch_task.cancel()
                await asyncio.gather(patch_task, return_exceptions=True)
            if "login_task" in locals() and not login_task.done():
                login_task.cancel()
                await asyncio.gather(login_task, return_exceptions=True)

    assert patch_response.status_code == 200
    assert inactive_login.status_code == 401
    reactivated = await client.patch(
        f"/api/v1/users/{user.id}", headers=owner_auth, json={"is_active": True}
    )
    assert reactivated.status_code == 200

    reactivated_login = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": "valid-password-123"}
    )
    assert reactivated_login.status_code == 200
    async with factory() as session:
        sessions = (
            await session.scalars(select(AuthSession).where(AuthSession.user_id == user.id))
        ).all()
        assert len(sessions) == 1
        assert sessions[0].token_hash == token_digest(reactivated_login.json()["access_token"])
        assert sessions[0].revoked_at is None


async def test_last_owner_deactivation_is_rejected(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    me = (await client.get("/api/v1/auth/me", headers=auth)).json()
    response = await client.patch(
        f"/api/v1/users/{me['id']}", headers=auth, json={"is_active": False}
    )
    assert response.status_code == 409
    async with factory() as session:
        active_owners = await session.scalar(
            select(func.count())
            .select_from(UserRole)
            .join(User, User.id == UserRole.user_id)
            .join(Role, Role.id == UserRole.role_id)
            .where(
                Role.name == "owner",
                UserRole.scope_type == "global",
                UserRole.scope_id.is_(None),
                User.is_active.is_(True),
            )
        )
        assert active_owners == 1


async def test_last_owner_role_revocation_is_rejected(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    me = (await client.get("/api/v1/auth/me", headers=auth)).json()
    async with factory() as session:
        assignment = await session.scalar(select(UserRole).where(UserRole.user_id == me["id"]))
        assert assignment is not None
        assignment_id = str(assignment.id)
    response = await client.delete(f"/api/v1/users/{me['id']}/roles/{assignment_id}", headers=auth)
    assert response.status_code == 409
    async with factory() as session:
        active_owners = await session.scalar(
            select(func.count())
            .select_from(UserRole)
            .join(User, User.id == UserRole.user_id)
            .join(Role, Role.id == UserRole.role_id)
            .where(
                Role.name == "owner",
                UserRole.scope_type == "global",
                UserRole.scope_id.is_(None),
                User.is_active.is_(True),
            )
        )
        assert active_owners == 1


async def test_scoped_role_grants_reject_unknown_companies_and_unsupported_stages(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    user = await _create_user(
        factory, f"scoped-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        role = Role(name=f"concurrent-{uuid4().hex}", is_system=False)
        session.add(role)
        await session.commit()

    unknown_company = await client.post(
        f"/api/v1/users/{user.id}/roles",
        headers=auth,
        json={"role_id": str(role.id), "scope_type": "company", "scope_id": str(uuid4())},
    )
    unsupported_stage = await client.post(
        f"/api/v1/users/{user.id}/roles",
        headers=auth,
        json={"role_id": str(role.id), "scope_type": "stage", "scope_id": str(uuid4())},
    )

    assert unknown_company.status_code == 422
    assert unsupported_stage.status_code == 422


async def test_concurrent_global_role_grants_return_one_conflict(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    user = await _create_user(
        factory, f"concurrent-role-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        role = Role(name=f"concurrent-{uuid4().hex}", is_system=False)
        session.add(role)
        await session.commit()

    url = f"/api/v1/users/{user.id}/roles"
    payload = {"role_id": str(role.id), "scope_type": "global"}
    responses = await asyncio.gather(
        client.post(url, headers=auth, json=payload),
        client.post(url, headers=auth, json=payload),
    )

    assert sorted(response.status_code for response in responses) == [201, 409]
    async with factory() as session:
        assignments = await session.scalar(
            select(func.count())
            .select_from(UserRole)
            .where(
                UserRole.user_id == user.id,
                UserRole.role_id == role.id,
                UserRole.scope_type == "global",
                UserRole.scope_id.is_(None),
            )
        )
    assert assignments == 1


async def test_non_owner_cannot_grant_role_or_reset_another_password(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    user = await _create_user(
        factory, f"ordinary-{uuid4()}@example.test", "integration-test-password"
    )
    target = await _create_user(
        factory, f"target-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        permission = Permission(resource="users", action="update")
        role = Role(name=f"updater-{uuid4().hex}", is_system=False)
        session.add_all([permission, role])
        await session.flush()
        session.add_all(
            [
                RolePermission(role_id=role.id, permission_id=permission.id, scope_type="global"),
                UserRole(user_id=user.id, role_id=role.id, scope_type="global"),
            ]
        )
        await session.commit()
    login = await client.post(
        "/api/v1/auth/login",
        json={
            "email": user.email,
            "password": "integration-test-password",
        },
    )
    auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
    response = await client.patch(
        f"/api/v1/users/{target.id}", headers=auth, json={"password": "new-integration-password"}
    )
    assert response.status_code == 403
    async with factory() as session:
        count = await session.scalar(
            select(func.count()).select_from(UserRole).where(UserRole.user_id == target.id)
        )
        assert count == 0


async def test_companies_are_scoped_to_cash_read_and_owner_sees_all(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    user = await _create_user(
        factory, f"company-reader-{uuid4()}@example.test", "integration-test-password"
    )
    denied_user = await _create_user(
        factory, f"company-denied-{uuid4()}@example.test", "integration-test-password"
    )
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": user.email, "password": "integration-test-password"},
    )
    ordinary_auth = {"Authorization": f"Bearer {login.json()['access_token']}"}
    async with factory() as session:
        party = Party(party_type="company", display_name="Private party label")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Company {uuid4()}")
        session.add(company)
        party_b = Party(party_type="company", display_name="Other private party label")
        session.add(party_b)
        await session.flush()
        company_b = Company(party_id=party_b.id, name=f"Company {uuid4()}")
        permission = Permission(resource="cash", action="read")
        role = Role(name=f"cash-reader-{uuid4().hex}", is_system=False)
        session.add_all([company_b, permission, role])
        await session.flush()
        session.add_all(
            [
                RolePermission(role_id=role.id, permission_id=permission.id, scope_type="company"),
                UserRole(
                    user_id=user.id,
                    role_id=role.id,
                    scope_type="company",
                    scope_id=str(company.id),
                ),
            ]
        )
        await session.commit()
        company_id, company_name = str(company.id), company.name
        company_b_id, company_b_name = str(company_b.id), company_b.name

    assert (await client.get("/api/v1/companies")).status_code == 401
    denied_login = await client.post(
        "/api/v1/auth/login",
        json={"email": denied_user.email, "password": "integration-test-password"},
    )
    denied_auth = {"Authorization": f"Bearer {denied_login.json()['access_token']}"}
    denied_response = await client.get("/api/v1/companies", headers=denied_auth)
    assert denied_response.status_code == 200 and denied_response.json() == []
    response = await client.get("/api/v1/companies?company_id=not-a-company", headers=ordinary_auth)
    assert response.status_code == 200
    assert response.json() == [{"id": company_id, "name": company_name}]
    assert company_b_id not in response.text and company_b_name not in response.text
    owner_response = await client.get("/api/v1/companies", headers=owner_auth)
    assert owner_response.status_code == 200
    item = next(company for company in owner_response.json() if company["id"] == company_id)
    assert item == {"id": company_id, "name": company_name}
    assert "party_id" not in item and "display_name" not in item
    assert {company["id"] for company in owner_response.json()} == {company_id, company_b_id}


async def test_role_assignment_and_permission_grant_reads_require_system_global_owner(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    owner_auth = await _owner_auth(client, factory)
    user = await _create_user(
        factory, f"assigned-{uuid4()}@example.test", "integration-test-password"
    )
    ordinary = await _create_user(
        factory, f"ordinary-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        role = Role(name=f"reader-{uuid4().hex}", is_system=False)
        permission = Permission(resource="inventory", action="read")
        session.add_all([role, permission])
        await session.flush()
        assignment = UserRole(user_id=user.id, role_id=role.id, scope_type="global")
        grant = RolePermission(role_id=role.id, permission_id=permission.id, scope_type="global")
        session.add_all([assignment, grant])
        await session.commit()
        assignment_id, grant_id = str(assignment.id), str(grant.id)
        user_id, role_id = str(user.id), str(role.id)

    ordinary_login = await client.post(
        "/api/v1/auth/login",
        json={"email": ordinary.email, "password": "integration-test-password"},
    )
    ordinary_auth = {"Authorization": f"Bearer {ordinary_login.json()['access_token']}"}
    assignment_path = f"/api/v1/users/{user_id}/roles"
    grant_path = f"/api/v1/roles/{role_id}/permissions"
    assert (await client.get(assignment_path)).status_code == 401
    assert (await client.get(grant_path, headers=ordinary_auth)).status_code == 403
    assert (await client.get(assignment_path, headers=ordinary_auth)).status_code == 403

    assignments = await client.get(f"{assignment_path}?limit=1&offset=0", headers=owner_auth)
    grants = await client.get(f"{grant_path}?limit=1&offset=0", headers=owner_auth)
    assert assignments.status_code == grants.status_code == 200
    assignment_body, grant_body = assignments.json(), grants.json()
    assert assignment_body == {
        "items": [
            {
                "id": assignment_id,
                "user_id": user_id,
                "role_id": role_id,
                "role_name": role.name,
                "scope_type": "global",
                "scope_id": None,
            }
        ],
        "total": 1,
        "limit": 1,
        "offset": 0,
    }
    assert grant_body == {
        "items": [
            {
                "id": grant_id,
                "role_id": role_id,
                "permission_id": str(permission.id),
                "resource": "inventory",
                "action": "read",
                "scope_type": "global",
            }
        ],
        "total": 1,
        "limit": 1,
        "offset": 0,
    }
    assert "password" not in assignments.text and "token" not in assignments.text
    assert "password" not in grants.text and "token" not in grants.text


async def test_role_assignment_reads_require_system_owner_not_custom_owner_name(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    user = await _create_user(
        factory, f"fake-owner-{uuid4()}@example.test", "integration-test-password"
    )
    async with factory() as session:
        role = Role(name="owner", is_system=False)
        session.add(role)
        await session.flush()
        session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
        await session.commit()
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": user.email, "password": "integration-test-password"},
    )
    response = await client.get(
        f"/api/v1/users/{user.id}/roles",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert response.status_code == 403
    async with factory() as session:
        await session.execute(delete(UserRole).where(UserRole.user_id == user.id))
        await session.delete(role)
        await session.commit()


async def test_draft_order_preserves_decimal_quantities_and_has_no_stock_or_payment_effects(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name="Draft test company")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Draft company {uuid4()}")
        product = CatalogProduct(name="Draft product", product_type="physical")
        session.add_all([company, product])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=f"draft-{uuid4()}", name="Variant")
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
        company_id, variant_id = str(company.id), str(variant.id)

    created = await client.post(
        "/api/v1/orders",
        headers={**auth, "Idempotency-Key": f"draft-{uuid4()}"},
        json={
            "company_id": company_id,
            "channel": "pos",
            "items": [{"variant_id": variant_id, "quantity": "1.234567"}],
        },
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["status"] == "draft"
    assert body["company_id"] == company_id
    assert body["items"][0]["quantity"] == "1.234567"
    assert not {"price", "tax", "total", "payment"} & body.keys()

    fetched = await client.get(f"/api/v1/orders/{body['id']}", headers=auth)
    listed = await client.get(f"/api/v1/orders?company_id={company_id}", headers=auth)
    assert fetched.status_code == listed.status_code == 200
    assert fetched.json() == body
    assert any(order["id"] == body["id"] for order in listed.json())

    async with factory() as session:
        quantity = await session.scalar(
            select(OrderItem.quantity).where(OrderItem.order_id == body["id"])
        )
        assert quantity == Decimal("1.234567")
        assert await session.scalar(select(Order.status).where(Order.id == body["id"])) == "draft"
        assert await session.scalar(select(func.count()).select_from(InventoryMovement)) == 0


async def test_add_item_to_draft_order_is_idempotent_and_audited(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name="Add item company")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Add item {uuid4()}")
        product = CatalogProduct(name="Add item product", product_type="physical")
        session.add_all([company, product])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=f"add-{uuid4()}", name="Variant")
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
        owner = await session.scalar(select(User).where(User.email.like("owner-%@example.test")))
        assert owner is not None
        order = Order(company_id=company.id, channel="pos", status="draft", created_by=owner.id)
        session.add(order)
        await session.commit()
        order_id, variant_id = str(order.id), str(variant.id)

    key = f"add-item-{uuid4()}"
    headers = {**auth, "Idempotency-Key": key}
    path = f"/api/v1/orders/{order_id}/items"
    payload = {"variant_id": variant_id, "quantity": "2.5"}
    response = await client.post(path, headers=headers, json=payload)
    assert response.status_code == 201, response.text
    replay = await client.post(path, headers=headers, json=payload)
    assert replay.status_code == 201
    assert replay.json() == response.json()
    assert response.json()["quantity"] == "2.5"

    async with factory() as session:
        items = (
            await session.scalars(select(OrderItem).where(OrderItem.order_id == order_id))
        ).all()
        assert len(items) == 1
        assert items[0].quantity == Decimal("2.5")
        assert await session.scalar(select(func.count()).select_from(InventoryMovement)) == 0
        assert (
            await session.scalar(
                select(func.count())
                .select_from(OperationAuditEvent)
                .where(
                    OperationAuditEvent.action == "order_item.added",
                    OperationAuditEvent.resource_id == items[0].id,
                )
            )
            == 1
        )

    mismatch = await client.post(
        path, headers=headers, json={"variant_id": variant_id, "quantity": "3"}
    )
    assert mismatch.status_code == 409


async def test_draft_order_history_filters_by_company_date_status_and_pagination(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    owner_id_response = await client.get("/api/v1/auth/me", headers=auth)
    owner_id = owner_id_response.json()["id"]
    async with factory() as session:
        companies: list[Company] = []
        for name in ("History company A", "History company B"):
            party = Party(party_type="company", display_name=name)
            session.add(party)
            await session.flush()
            company = Company(party_id=party.id, name=f"{name} {uuid4()}")
            session.add(company)
            companies.append(company)
        await session.flush()
        timestamps = [
            datetime(2026, 1, 1, tzinfo=UTC),
            datetime(2026, 1, 2, tzinfo=UTC),
            datetime(2026, 1, 3, tzinfo=UTC),
        ]
        orders = [
            Order(company_id=companies[0].id, channel="pos", created_by=uuid4(), created_at=when)
            for when in timestamps[:2]
        ]
        orders.append(
            Order(
                company_id=companies[1].id,
                channel="pos",
                created_by=uuid4(),
                created_at=timestamps[2],
            )
        )
        for order in orders:
            order.created_by = owner_id
        session.add_all(orders)
        await session.commit()
        company_id = str(companies[0].id)

    response = await client.get(
        f"/api/v1/orders?company_id={company_id}&status=draft"
        "&created_from=2026-01-02T00:00:00Z&created_to=2026-01-02T00:00:00Z"
        "&limit=1&offset=0",
        headers=auth,
    )
    assert response.status_code == 200, response.text
    assert len(response.json()) == 1
    assert response.json()[0]["created_at"].startswith("2026-01-02T00:00:00")

    first_page = await client.get(
        f"/api/v1/orders?company_id={company_id}&limit=1&offset=0", headers=auth
    )
    second_page = await client.get(
        f"/api/v1/orders?company_id={company_id}&limit=1&offset=1", headers=auth
    )
    assert first_page.status_code == second_page.status_code == 200
    assert first_page.json()[0]["id"] != second_page.json()[0]["id"]

    invalid_status = await client.get(
        f"/api/v1/orders?company_id={company_id}&status=invalid", headers=auth
    )
    assert invalid_status.status_code == 422
    confirmed = await client.get(
        f"/api/v1/orders?company_id={company_id}&status=confirmed", headers=auth
    )
    assert confirmed.status_code == 200
    assert confirmed.json() == []


async def test_draft_order_idempotency_replays_and_rejects_mismatch(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name="Idempotency company")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Idempotency {uuid4()}")
        product = CatalogProduct(name="Idempotency product", product_type="physical")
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
        company_id, variant_id = str(company.id), str(variant.id)

    key = f"draft-{uuid4()}"
    payload = {
        "company_id": company_id,
        "channel": "pos",
        "items": [{"variant_id": variant_id, "quantity": "1.25"}],
    }
    headers = {**auth, "Idempotency-Key": key}
    first = await client.post("/api/v1/orders", headers=headers, json=payload)
    replay = await client.post("/api/v1/orders", headers=headers, json=payload)
    assert first.status_code == replay.status_code == 201
    assert first.json() == replay.json()

    mismatch = await client.post(
        "/api/v1/orders",
        headers=headers,
        json={**payload, "items": [{"variant_id": variant_id, "quantity": "2"}]},
    )
    assert mismatch.status_code == 409
    missing_key = await client.post("/api/v1/orders", headers=auth, json=payload)
    assert missing_key.status_code == 422
    other_actor = await _owner_auth(client, factory, replace_owner=True)
    actor_conflict = await client.post(
        "/api/v1/orders", headers={**other_actor, "Idempotency-Key": key}, json=payload
    )
    assert actor_conflict.status_code == 409
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 1
        assert await session.scalar(select(func.count()).select_from(IdempotencyKey)) == 1


async def test_concurrent_draft_order_retries_create_one_order(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        party = Party(party_type="company", display_name="Concurrent company")
        session.add(party)
        await session.flush()
        company = Company(party_id=party.id, name=f"Concurrent {uuid4()}")
        product = CatalogProduct(name="Concurrent product", product_type="physical")
        session.add_all([company, product])
        await session.flush()
        variant = CatalogVariant(product_id=product.id, sku=f"race-{uuid4()}", name="Variant")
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
        company_id, variant_id = str(company.id), str(variant.id)
    headers = {**auth, "Idempotency-Key": f"race-{uuid4()}"}
    payload = {
        "company_id": company_id,
        "channel": "pos",
        "items": [{"variant_id": variant_id, "quantity": "1"}],
    }
    responses = await asyncio.gather(
        client.post("/api/v1/orders", headers=headers, json=payload),
        client.post("/api/v1/orders", headers=headers, json=payload),
    )
    assert [response.status_code for response in responses] == [201, 201]
    assert responses[0].json() == responses[1].json()
    async with factory() as session:
        assert await session.scalar(select(func.count()).select_from(Order)) == 1


async def test_bom_versions_are_immutable_and_calculation_is_theoretical_only(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        products = [
            CatalogProduct(name=f"BOM {uuid4()}", product_type="raw_material") for _ in range(2)
        ]
        session.add_all(products)
        await session.flush()
        output = CatalogVariant(product_id=products[0].id, sku=f"bom-out-{uuid4()}", name="Output")
        component = CatalogVariant(product_id=products[1].id, sku=f"bom-in-{uuid4()}", name="Input")
        session.add_all([output, component])
        await session.commit()
        output_id, component_id = str(output.id), str(component.id)

    created = await client.post(
        f"/api/v1/bom/variants/{output_id}/versions",
        headers=auth,
        json={"components": [{"variant_id": component_id, "quantity": "0.125", "unit": "m"}]},
    )
    assert created.status_code == 201, created.text
    version_id = created.json()["id"]
    calculated = await client.post(
        f"/api/v1/bom/versions/{version_id}/calculate",
        headers=auth,
        json={"quantity": "2.5"},
    )
    assert calculated.status_code == 200, calculated.text
    assert calculated.json()["components"][0]["required_quantity"] == "0.3125000"
    async with factory() as session:
        stored = await session.scalar(
            select(BomComponent).where(BomComponent.version_id == version_id)
        )
        version = await session.get(BomVersion, version_id)
        movement_count = await session.scalar(select(func.count()).select_from(InventoryMovement))
        assert stored is not None and stored.quantity == Decimal("0.125000")
        assert version is not None and version.is_sealed
        assert movement_count == 0
        stored.quantity = Decimal("9")
        with pytest.raises(DBAPIError):
            await session.commit()


async def test_bom_versions_list_is_paginated_and_owner_only(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    async with factory() as session:
        products = [
            CatalogProduct(name=f"BOM list {uuid4()}", product_type="raw_material")
            for _ in range(2)
        ]
        session.add_all(products)
        await session.flush()
        output = CatalogVariant(product_id=products[0].id, sku=f"list-out-{uuid4()}", name="Output")
        component = CatalogVariant(
            product_id=products[1].id, sku=f"list-in-{uuid4()}", name="Input"
        )
        session.add_all([output, component])
        await session.commit()
        output_id, component_id = str(output.id), str(component.id)

    for quantity in ("1", "2", "3"):
        created = await client.post(
            f"/api/v1/bom/variants/{output_id}/versions",
            headers=auth,
            json={"components": [{"variant_id": component_id, "quantity": quantity, "unit": "kg"}]},
        )
        assert created.status_code == 201, created.text

    first = await client.get(
        f"/api/v1/bom/variants/{output_id}/versions?page=1&page_size=2", headers=auth
    )
    assert first.status_code == 200, first.text
    payload = first.json()
    assert payload["page"] == 1
    assert payload["page_size"] == 2
    assert payload["total"] == 3
    assert [item["version"] for item in payload["data"]] == [3, 2]
    assert payload["data"][0]["components"] == [
        {
            "variant_id": component_id,
            "quantity_per_unit": "3.000000",
            "unit": "kg",
            "required_quantity": None,
        }
    ]
    assert "created_by" not in payload["data"][0]
    second = await client.get(
        f"/api/v1/bom/variants/{output_id}/versions?page=2&page_size=2", headers=auth
    )
    assert [item["version"] for item in second.json()["data"]] == [1]

    non_owner = await _create_user(
        factory, f"reader-{uuid4()}@example.test", "integration-test-password"
    )
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": non_owner.email, "password": "integration-test-password"},
    )
    denied = await client.get(
        f"/api/v1/bom/variants/{output_id}/versions",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
    )
    assert denied.status_code == 403


async def test_initial_entities_are_owner_only_transactional_and_audited(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    company_response = await client.post(
        "/api/v1/companies", headers=auth, json={"name": "Northwind Legal"}
    )
    assert company_response.status_code == 201, company_response.text
    company_data = company_response.json()
    person_response = await client.post(
        "/api/v1/owners", headers=auth, json={"display_name": "Inventario titular"}
    )
    assert person_response.status_code == 201, person_response.text
    location_response = await client.post(
        "/api/v1/locations",
        headers=auth,
        json={"name": "Bodega global", "company_id": None},
    )
    assert location_response.status_code == 201, location_response.text

    async with factory() as session:
        party = await session.get(Party, company_data["party_id"])
        person = await session.get(Party, person_response.json()["id"])
        audits = (
            await session.scalars(
                select(EntityCreationAudit).order_by(EntityCreationAudit.occurred_at)
            )
        ).all()
        assert party is not None and party.party_type == "legal_entity"
        assert person is not None and person.party_type == "natural_person"
        assert len(audits) == 3
        assert all(row.actor_id is not None and row.occurred_at is not None for row in audits)
        assert not hasattr(person, "tax_id")

    no_auth = await client.post("/api/v1/companies", json={"name": "Unauth"})
    ordinary = await _create_user(
        factory, f"entity-{uuid4()}@example.test", "integration-test-password"
    )
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": ordinary.email, "password": "integration-test-password"},
    )
    forbidden = await client.post(
        "/api/v1/locations",
        headers={"Authorization": f"Bearer {login.json()['access_token']}"},
        json={"name": "No permitido"},
    )
    assert no_auth.status_code == 401
    assert forbidden.status_code == 403
    duplicate = await client.post(
        "/api/v1/companies", headers=auth, json={"name": "northwind legal"}
    )
    assert duplicate.status_code == 409
    extra_fiscal_data = await client.post(
        "/api/v1/owners",
        headers=auth,
        json={"display_name": "Sin fiscal", "tax_id": "inventado"},
    )
    assert extra_fiscal_data.status_code == 422


async def test_entity_creation_audit_list_is_owner_only_paginated_and_append_only(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)
    created = await client.post("/api/v1/companies", headers=auth, json={"name": "Audit list"})
    assert created.status_code == 201
    entity_id = created.json()["id"]
    async with factory() as session:
        rows = (
            await session.scalars(
                select(EntityCreationAudit).where(EntityCreationAudit.entity_id == entity_id)
            )
        ).all()
        assert len(rows) == 1
        audit_id = rows[0].id

    path = "/api/v1/entities/audit"
    assert (await client.get(path)).status_code == 401
    ordinary = await _create_user(
        factory, f"audit-reader-{uuid4()}@example.test", "integration-test-password"
    )
    login = await client.post(
        "/api/v1/auth/login",
        json={"email": ordinary.email, "password": "integration-test-password"},
    )
    assert (
        await client.get(path, headers={"Authorization": f"Bearer {login.json()['access_token']}"})
    ).status_code == 403

    first = await client.get(path + "?entity_type=company&limit=1&offset=0", headers=auth)
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["total"] == 1 and body["limit"] == 1 and body["offset"] == 0
    item = body["items"][0]
    assert item["id"] == str(audit_id)
    assert item["entity_type"] == "company" and item["entity_id"] == entity_id
    assert set(item) == {"id", "entity_type", "entity_id", "actor_id", "occurred_at"}
    assert "email" not in first.text and "password" not in first.text
    assert (await client.get(path + "?entity_id=missing", headers=auth)).json()["total"] == 0

    async with factory() as session:
        stored = await session.get(EntityCreationAudit, audit_id)
        assert stored is not None
        stored.entity_type = "changed"
        with pytest.raises(DBAPIError):
            await session.commit()
        await session.rollback()
        with pytest.raises(DBAPIError):
            await session.execute(
                delete(EntityCreationAudit).where(EntityCreationAudit.id == audit_id)
            )
            await session.commit()


async def test_concurrent_entity_creation_preserves_unique_conflicts_and_audit(
    identity_http: tuple[AsyncClient, async_sessionmaker[AsyncSession]],
) -> None:
    client, factory = identity_http
    auth = await _owner_auth(client, factory)

    company_results = await asyncio.gather(
        *(
            client.post("/api/v1/companies", headers=auth, json={"name": "Race Company"})
            for _ in range(2)
        )
    )
    location_results = await asyncio.gather(
        *(
            client.post("/api/v1/locations", headers=auth, json={"name": "Race Location"})
            for _ in range(2)
        )
    )
    owner_results = await asyncio.gather(
        *(
            client.post("/api/v1/owners", headers=auth, json={"display_name": "Race Owner"})
            for _ in range(2)
        )
    )

    for results in (company_results, location_results):
        assert sorted(response.status_code for response in results) == [201, 409]
        conflict = next(response for response in results if response.status_code == 409)
        assert "Race" not in conflict.text
        assert "IntegrityError" not in conflict.text
    assert [response.status_code for response in owner_results] == [201, 201]

    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count())
                .select_from(Company)
                .where(func.lower(Company.name) == "race company")
            )
            == 1
        )
        assert (
            await session.scalar(
                select(func.count())
                .select_from(EntityCreationAudit)
                .where(EntityCreationAudit.entity_type.in_(("company", "location")))
            )
            == 2
        )
        assert (
            await session.scalar(
                select(func.count())
                .select_from(EntityCreationAudit)
                .where(EntityCreationAudit.entity_type == "natural_person")
            )
            == 2
        )
