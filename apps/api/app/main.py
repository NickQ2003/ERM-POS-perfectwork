"""FastAPI application factory and ASGI entrypoint.

Run locally with::

    uvicorn app.main:app --reload
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.api.v1.router import api_router
from app.core.config import Settings, get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import CorrelationIdMiddleware
from app.db.session import create_engine, create_session_factory, dispose_engine
from app.modules.health.router import health_router

logger = logging.getLogger(__name__)

DESCRIPTION = """
Backend API for **AdminGranFormato** (PerfectWork and Supercupos).

* Operative endpoints: `/health` (liveness) and `/ready` (readiness).
* Business endpoints are exposed under `/api/v1` and will grow sprint by sprint.
* `POST /api/v1/orders/{order_id}/confirm-stock` is experimental stock reservation only;
  it does not record payment, create a cash effect, or represent a fiscal sale.
"""


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the FastAPI application."""

    resolved_settings = settings or get_settings()
    configure_logging(resolved_settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(resolved_settings)
        app.state.engine = engine
        app.state.session_factory = create_session_factory(engine) if engine is not None else None
        logger.info(
            "application_started",
            extra={
                "environment": resolved_settings.environment.value,
                "version": resolved_settings.app_version,
                "database_configured": engine is not None,
            },
        )
        try:
            yield
        finally:
            await dispose_engine(engine)
            logger.info("application_stopped")

    app = FastAPI(
        title=resolved_settings.app_name,
        version=resolved_settings.app_version,
        description=DESCRIPTION,
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
        openapi_url="/openapi.json",
    )
    app.state.settings = resolved_settings

    if resolved_settings.trusted_hosts:
        app.add_middleware(
            TrustedHostMiddleware,
            allowed_hosts=resolved_settings.trusted_hosts,
        )
    app.add_middleware(CorrelationIdMiddleware)
    register_exception_handlers(app)

    app.include_router(health_router)
    app.include_router(api_router, prefix=resolved_settings.api_v1_prefix)
    return app


app = create_app()
