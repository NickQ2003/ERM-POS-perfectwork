"""Correlation ID propagation.

A correlation ID is generated per request (or taken from the inbound
``X-Correlation-ID`` header) and attached to every log record emitted while the
request is being processed.
"""

from __future__ import annotations

import re
import uuid
from contextvars import ContextVar, Token

CORRELATION_ID_HEADER = "X-Correlation-ID"
CORRELATION_ID_PATTERN = re.compile(r"^[A-Za-z0-9._-]{1,128}$")

_correlation_id: ContextVar[str | None] = ContextVar("correlation_id", default=None)


def get_correlation_id() -> str | None:
    """Return the correlation ID bound to the current context (if any)."""

    return _correlation_id.get()


def set_correlation_id(value: str | None) -> Token[str | None]:
    """Bind a correlation ID to the current context and return the reset token."""

    return _correlation_id.set(value)


def reset_correlation_id(token: Token[str | None]) -> None:
    """Restore the previous correlation ID."""

    _correlation_id.reset(token)


def new_correlation_id() -> str:
    """Generate a new correlation ID."""

    return uuid.uuid4().hex


def normalize_correlation_id(raw: str | None) -> str:
    """Return a safe correlation ID, generating one when the input is invalid."""

    if raw and CORRELATION_ID_PATTERN.match(raw):
        return raw
    return new_correlation_id()
