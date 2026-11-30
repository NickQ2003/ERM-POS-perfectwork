"""Tests for the readiness endpoint."""

from __future__ import annotations

import asyncio
import os
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient

from app.core.config import Environment, Settings
from app.main import create_app
from app.modules.health.service import check_database

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")


@pytest.mark.asyncio
async def test_readiness_timeout_fails_closed_without_sensitive_details() -> None:
    session = AsyncMock()
    session.__aenter__.return_value = session

    async def slow_execute(*_args: object, **_kwargs: object) -> None:
        await asyncio.sleep(1)

    session.execute.side_effect = slow_execute
    session_factory = lambda: session  # noqa: E731
    settings = Settings(environment=Environment.test, readiness_timeout_seconds=0.01)

    result = await check_database(session_factory, settings)  # type: ignore[arg-type]

    assert result.status == "error"
    assert result.detail == "Database readiness check failed"


@pytest.mark.asyncio
async def test_readiness_recovers_after_timed_out_probe() -> None:
    session = AsyncMock()
    session.__aenter__.return_value = session

    calls = 0

    async def recoverable_execute(*_args: object, **_kwargs: object) -> None:
        nonlocal calls
        calls += 1
        if calls == 1:
            await asyncio.sleep(1)

    session.execute.side_effect = recoverable_execute
    session_factory = lambda: session  # noqa: E731
    settings = Settings(environment=Environment.test, readiness_timeout_seconds=0.01)

    timed_out = await check_database(session_factory, settings)  # type: ignore[arg-type]
    recovered = await check_database(session_factory, settings)  # type: ignore[arg-type]

    assert timed_out.status == "error"
    assert recovered.status == "ok"


def test_ready_fails_when_database_is_not_configured(client_without_db: TestClient) -> None:
    response = client_without_db.get("/ready")

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "not_ready"
    assert payload["checks"]["database"]["status"] == "error"


def test_ready_fails_when_database_is_unreachable() -> None:
    """A configured but unreachable database must produce 503."""

    settings = Settings(
        environment=Environment.test,
        # Port 1 is reserved and never accepts PostgreSQL connections.
        database_url="postgresql+asyncpg://app:app@127.0.0.1:1/app",
        database_connect_timeout_seconds=1,
        readiness_timeout_seconds=2,
    )
    app = create_app(settings)

    with TestClient(app) as client:
        response = client.get("/ready")

    assert response.status_code == 503
    payload = response.json()
    assert payload["status"] == "not_ready"
    assert payload["checks"]["database"]["status"] == "error"
    assert payload["checks"]["database"]["detail"]


@pytest.mark.integration
@pytest.mark.skipif(not TEST_DATABASE_URL, reason="TEST_DATABASE_URL is not configured")
def test_ready_succeeds_when_database_is_available() -> None:
    settings = Settings(environment=Environment.test, database_url=TEST_DATABASE_URL)
    app = create_app(settings)

    with TestClient(app) as client:
        response = client.get("/ready")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ready"
    assert payload["checks"]["database"]["status"] == "ok"
    assert payload["checks"]["database"]["latency_ms"] is not None
