"""Engine and session factory management for SQLAlchemy 2 (async)."""

from __future__ import annotations

from collections.abc import AsyncIterator

from fastapi import Request
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings


def create_engine(settings: Settings) -> AsyncEngine | None:
    """Create the async engine from settings.

    Returns ``None`` when no database URL is configured so that the process can
    still boot and expose ``/health`` while the database is not provisioned.
    """

    if not settings.database_url:
        return None
    kwargs: dict[str, object] = {
        "echo": settings.database_echo,
        "pool_pre_ping": True,
        "future": True,
    }
    if not settings.is_sqlite:
        kwargs.update(
            pool_size=settings.database_pool_size,
            max_overflow=settings.database_max_overflow,
            pool_recycle=settings.database_pool_recycle_seconds,
            connect_args={"timeout": settings.database_connect_timeout_seconds},
        )
    return create_async_engine(settings.database_url, **kwargs)


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """Create an async session factory bound to ``engine``."""

    return async_sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)


async def dispose_engine(engine: AsyncEngine | None) -> None:
    """Dispose the engine connection pool (idempotent)."""

    if engine is not None:
        await engine.dispose()


def get_session_factory(request: Request) -> async_sessionmaker[AsyncSession] | None:
    """FastAPI dependency returning the session factory stored in app state."""

    return getattr(request.app.state, "session_factory", None)


async def get_session(
    request: Request,
) -> AsyncIterator[AsyncSession]:
    """FastAPI dependency yielding a transactional session.

    The session is committed on success and rolled back on failure, so route
    handlers can rely on transactional boundaries for critical operations.
    """

    session_factory = get_session_factory(request)
    if session_factory is None:
        from app.core.errors import ServiceUnavailableError

        raise ServiceUnavailableError("Database is not configured")

    async with session_factory() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
