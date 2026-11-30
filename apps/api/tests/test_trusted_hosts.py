"""HTTP behavior for the configured trusted-host boundary."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Environment, Settings
from app.main import create_app


def test_allows_configured_hosts_and_rejects_unconfigured_host() -> None:
    app = create_app(
        Settings(
            environment=Environment.test,
            database_url=None,
            trusted_hosts=["localhost", "127.0.0.1", "api"],
        )
    )

    with TestClient(app) as client:
        allowed = client.get("/health", headers={"host": "api"})
        rejected = client.get("/health", headers={"host": "attacker.example"})

    assert allowed.status_code == 200
    assert rejected.status_code == 400
