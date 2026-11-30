"""Readiness probe logic.

The readiness check must fail when the database is unavailable, so the probe
uses a short timeout and never lets a hanging connection block the endpoint.
"""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import Settings
from app.modules.health.schemas import DatabaseCheck, ReadyResponse


async def check_database(
    session_factory: async_sessionmaker[AsyncSession] | None,
    settings: Settings,
) -> DatabaseCheck:
    """Run a lightweight connectivity probe against the database."""

    if session_factory is None:
        return DatabaseCheck(status="error", detail="Database is not configured")

    started_at = time.perf_counter()
    try:
        async with asyncio.timeout(settings.readiness_timeout_seconds):
            async with session_factory() as session:
                await session.execute(text("SELECT 1"))
    except Exception:
        """Readiness probes never raise: failures are reported in the payload."""
        latency_ms = round((time.perf_counter() - started_at) * 1000, 2)
        return DatabaseCheck(
            status="error",
            latency_ms=latency_ms,
            detail="Database readiness check failed",
        )
    latency_ms = round((time.perf_counter() - started_at) * 1000, 2)
    return DatabaseCheck(status="ok", latency_ms=latency_ms)


def build_ready_response(
    settings: Settings,
    database_check: DatabaseCheck,
) -> ReadyResponse:
    """Assemble the readiness payload from the individual checks."""

    ready = database_check.status == "ok"
    return ReadyResponse(
        status="ready" if ready else "not_ready",
        service=settings.app_name,
        version=settings.app_version,
        environment=settings.environment.value,
        checks={"database": database_check},
        timestamp=datetime.now(UTC),
    )
