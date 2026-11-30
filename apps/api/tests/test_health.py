"""Tests for the liveness endpoint."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_health_returns_ok(client_without_db: TestClient) -> None:
    response = client_without_db.get("/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "AdminGranFormato API"
    assert payload["version"] == "0.1.0-test"
    assert payload["environment"] == "test"
    assert "timestamp" in payload


def test_health_does_not_require_database(client_without_db: TestClient) -> None:
    """Liveness must stay green even when the database is missing."""

    response = client_without_db.get("/health")

    assert response.status_code == 200


def test_health_returns_correlation_id_header(client_without_db: TestClient) -> None:
    response = client_without_db.get("/health")

    assert "X-Correlation-ID" in response.headers
    assert response.headers["X-Correlation-ID"]
