"""Pytest configuration and shared fixtures."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator, Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from httpx import ASGITransport, AsyncClient

from app.core.config import Environment, Settings
from app.main import create_app

TEST_DATABASE_URL = os.getenv("TEST_DATABASE_URL", "")


@pytest.fixture(scope="session")
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def settings_without_db() -> Settings:
    """Settings without a database (readiness must fail)."""

    return Settings(
        app_name="AdminGranFormato API",
        app_version="0.1.0-test",
        environment=Environment.test,
        database_url=None,
    )


@pytest.fixture
def client_without_db(settings_without_db: Settings) -> Iterator[TestClient]:
    """Test client for an application without a configured database."""

    app = create_app(settings_without_db)
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def app_with_db() -> Any:
    """Application configured against the integration database (if available)."""

    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not configured")

    settings = Settings(
        environment=Environment.test,
        database_url=TEST_DATABASE_URL,
        login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
    )
    return create_app(settings)


@pytest.fixture
async def async_client(app_with_db: Any) -> AsyncIterator[AsyncClient]:
    """Async HTTP client bound to the ASGI application."""

    transport = ASGITransport(app=app_with_db)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
