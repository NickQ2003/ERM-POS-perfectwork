"""HTTP middleware: correlation IDs and structured access logs."""

from __future__ import annotations

import logging
import time

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.correlation import (
    CORRELATION_ID_HEADER,
    normalize_correlation_id,
    reset_correlation_id,
    set_correlation_id,
)

logger = logging.getLogger("app.access")


class CorrelationIdMiddleware(BaseHTTPMiddleware):
    """Attach a correlation ID to every request/response pair.

    The inbound ``X-Correlation-ID`` header is honoured when it is safe to use,
    otherwise a new identifier is generated. The identifier is returned to the
    client in the response headers and is attached to every log record emitted
    while handling the request.
    """

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        correlation_id = normalize_correlation_id(request.headers.get(CORRELATION_ID_HEADER))
        token = set_correlation_id(correlation_id)
        request.state.correlation_id = correlation_id
        started_at = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            duration_ms = round((time.perf_counter() - started_at) * 1000, 2)
        response.headers[CORRELATION_ID_HEADER] = correlation_id
        logger.info(
            "request_completed",
            extra={
                "http_method": request.method,
                "path": request.url.path,
                "status_code": response.status_code,
                "duration_ms": duration_ms,
            },
        )
        reset_correlation_id(token)
        return response
