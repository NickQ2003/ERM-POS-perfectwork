"""Tests for the consistent error envelope and correlation IDs."""

from __future__ import annotations

from fastapi.testclient import TestClient


def test_unknown_route_returns_consistent_error(client_without_db: TestClient) -> None:
    response = client_without_db.get("/does-not-exist")

    assert response.status_code == 404
    payload = response.json()
    assert set(payload) == {"error"}
    error = payload["error"]
    assert error["code"] == "not_found"
    assert error["status_code"] == 404
    assert error["message"]
    assert "correlation_id" in error


def test_inbound_correlation_id_is_reused(client_without_db: TestClient) -> None:
    response = client_without_db.get("/health", headers={"X-Correlation-ID": "abc-123"})

    assert response.headers["X-Correlation-ID"] == "abc-123"


def test_invalid_correlation_id_is_replaced(client_without_db: TestClient) -> None:
    response = client_without_db.get("/health", headers={"X-Correlation-ID": "not valid!"})

    assert response.headers["X-Correlation-ID"] != "not valid!"
    assert response.headers["X-Correlation-ID"]


def test_openapi_is_available(client_without_db: TestClient) -> None:
    response = client_without_db.get("/openapi.json")

    assert response.status_code == 200
    payload = response.json()
    assert payload["info"]["version"] == "0.1.0-test"
    assert "/health" in payload["paths"]
    assert "/ready" in payload["paths"]
    assert "/api/v1/service-info" in payload["paths"]
