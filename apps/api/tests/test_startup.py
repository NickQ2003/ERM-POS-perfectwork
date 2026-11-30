"""Smoke test: the application boots cleanly from an empty environment."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.core.config import Environment, Settings
from app.main import create_app


def test_app_boots_without_database() -> None:
    settings = Settings(environment=Environment.test, database_url=None)
    app = create_app(settings)

    with TestClient(app) as client:
        assert client.get("/health").status_code == 200
        assert client.get("/api/v1/service-info").status_code == 200


def test_service_info_reports_version(client_without_db: TestClient) -> None:
    response = client_without_db.get("/api/v1/service-info")

    assert response.status_code == 200
    payload = response.json()
    assert payload["api_version"] == "v1"
    assert payload["environment"] == "test"
