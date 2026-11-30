"""PostgreSQL-backed, cross-instance login throttling."""

from __future__ import annotations

import hashlib
import hmac
import logging
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings

logger = logging.getLogger(__name__)


async def enforce_login_rate_limit(
    session: AsyncSession, request: Request, email: str, settings: Settings
) -> None:
    """Atomically count this login attempt by normalized account and socket peer."""
    peer = request.client.host if request.client is not None else "unknown"
    secret = settings.login_rate_limit_secret
    if not secret:
        raise HTTPException(503, "Authentication temporarily unavailable")
    hash_key = secret.encode("utf-8")
    identifiers = (
        (
            "account",
            hmac.new(hash_key, email.encode("utf-8"), hashlib.sha256).hexdigest(),
            settings.login_rate_limit_account_attempts,
        ),
        (
            "ip",
            hmac.new(hash_key, peer.encode("utf-8"), hashlib.sha256).hexdigest(),
            settings.login_rate_limit_ip_attempts,
        ),
    )
    now = datetime.now(UTC)
    window_start = now - timedelta(seconds=settings.login_rate_limit_window_seconds)
    expires_at = now + timedelta(seconds=settings.login_rate_limit_window_seconds * 2)
    blocked = False
    try:
        # Opportunistic bounded retention: expired rows cannot affect limits and are
        # removed on traffic without requiring a separate scheduler or external service.
        await session.execute(
            text("DELETE FROM login_rate_limits WHERE expires_at <= :now"), {"now": now}
        )
        for scope, key_hash, limit in identifiers:
            result = await session.execute(
                text("""
                    INSERT INTO login_rate_limits
                        (scope, key_hash, window_started_at, attempts, expires_at)
                    VALUES (:scope, :key_hash, :now, 1, :expires_at)
                    ON CONFLICT (scope, key_hash) DO UPDATE SET
                        window_started_at = CASE
                            WHEN login_rate_limits.window_started_at <= :window_start THEN :now
                            ELSE login_rate_limits.window_started_at
                        END,
                        attempts = CASE
                            WHEN login_rate_limits.window_started_at <= :window_start THEN 1
                            ELSE login_rate_limits.attempts + 1
                        END,
                        expires_at = CASE
                            WHEN login_rate_limits.window_started_at <= :window_start
                            THEN :expires_at
                            ELSE login_rate_limits.expires_at
                        END
                    RETURNING attempts
                """),
                {
                    "scope": scope,
                    "key_hash": key_hash,
                    "now": now,
                    "window_start": window_start,
                    "expires_at": expires_at,
                },
            )
            attempts = result.scalar_one()
            blocked = blocked or attempts > limit
        # The route raises for blocked attempts; persist counters before that so
        # the request dependency's exception rollback cannot erase the throttle.
        await session.commit()
    except SQLAlchemyError as error:
        logger.error(
            "login_rate_limit_store_unavailable",
            extra={"error_type": type(error).__name__},
        )
        raise HTTPException(503, "Authentication temporarily unavailable") from None

    if blocked:
        raise HTTPException(
            401, "Invalid email or password", headers={"WWW-Authenticate": "Bearer"}
        )
