"""Schemas for the operational endpoints."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    """Liveness response: the process is up and able to serve requests."""

    status: Literal["ok"] = "ok"
    service: str = Field(description="Service name")
    version: str = Field(description="Application version")
    environment: str = Field(description="Deployment environment")
    timestamp: datetime = Field(description="Server time (UTC)")


class DatabaseCheck(BaseModel):
    """Result of the database connectivity probe."""

    status: Literal["ok", "error"] = "ok"
    latency_ms: float | None = Field(default=None, description="Probe duration in milliseconds")
    detail: str | None = Field(default=None, description="Failure reason, if any")


class ReadyResponse(BaseModel):
    """Readiness response: the service can accept traffic."""

    status: Literal["ready", "not_ready"] = "ready"
    service: str = Field(description="Service name")
    version: str = Field(description="Application version")
    environment: str = Field(description="Deployment environment")
    checks: dict[str, DatabaseCheck] = Field(default_factory=dict)
    timestamp: datetime = Field(description="Server time (UTC)")


class ServiceInfoResponse(BaseModel):
    """Basic API metadata exposed under the versioned prefix."""

    name: str
    version: str
    environment: str
    api_version: str = "v1"
    docs_url: str = "/docs"
