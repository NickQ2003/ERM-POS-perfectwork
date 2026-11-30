"""Operational router exposing liveness and readiness probes.

These endpoints live outside the versioned business prefix so that container
orchestrators and load balancers can use stable URLs
(``GET /health`` and ``GET /ready``).
"""

from __future__ import annotations

from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response, status

from app.core.config import Settings
from app.db.session import get_session_factory
from app.modules.health.schemas import HealthResponse, ReadyResponse
from app.modules.health.service import build_ready_response, check_database

health_router = APIRouter(tags=["operations"])


def _get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


@health_router.get(
    "/health",
    response_model=HealthResponse,
    summary="Liveness probe",
    description="Returns 200 while the API process is able to serve requests.",
)
async def health(request: Request) -> HealthResponse:
    settings = _get_settings(request)
    return HealthResponse(
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment.value,
        timestamp=datetime.now(UTC),
    )


@health_router.get(
    "/ready",
    response_model=ReadyResponse,
    summary="Readiness probe",
    description=("Returns 200 only when the database is reachable; returns 503 otherwise."),
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadyResponse}},
)
async def ready(request: Request, response: Response) -> ReadyResponse:
    settings = _get_settings(request)
    session_factory = get_session_factory(request)
    database_check = await check_database(session_factory, settings)
    payload = build_ready_response(settings, database_check)
    if payload.status != "ready":
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return payload
