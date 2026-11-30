"""Application error types and consistent HTTP error handling.

Every error returned by the API uses the same envelope so clients can rely on a
single parsing strategy:

.. code-block:: json

    {
      "error": {
        "code": "not_found",
        "message": "Human readable message",
        "details": {},
        "correlation_id": "5f3..."
      }
    }
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.correlation import get_correlation_id

logger = logging.getLogger(__name__)


class AppError(Exception):
    """Base class for expected (business or technical) application errors."""

    status_code: int = 400
    code: str = "bad_request"

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        status_code: int | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        if code is not None:
            self.code = code
        if status_code is not None:
            self.status_code = status_code
        self.details = details or {}


class NotFoundError(AppError):
    """Raised when a resource does not exist."""

    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    """Raised when an operation conflicts with the current state."""

    status_code = 409
    code = "conflict"


class ValidationError(AppError):
    """Raised when domain validation fails."""

    status_code = 422
    code = "validation_error"


class ServiceUnavailableError(AppError):
    """Raised when a dependency (for example the database) is unavailable."""

    status_code = 503
    code = "service_unavailable"


def error_payload(
    code: str,
    message: str,
    *,
    details: dict[str, Any] | None = None,
    status_code: int = 400,
) -> dict[str, Any]:
    """Build the canonical error payload."""

    return {
        "error": {
            "code": code,
            "message": message,
            "details": details or {},
            "status_code": status_code,
            "correlation_id": get_correlation_id(),
        }
    }


def _json_error(
    code: str,
    message: str,
    *,
    status_code: int,
    details: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content=error_payload(code, message, details=details, status_code=status_code),
        headers=headers,
    )


def register_exception_handlers(app: FastAPI) -> None:
    """Register the consistent error handlers on the application."""

    @app.exception_handler(AppError)
    async def _handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        logger.warning(
            "application_error",
            extra={
                "error_code": exc.code,
                "path": request.url.path,
                "status_code": exc.status_code,
            },
        )
        return _json_error(
            exc.code,
            exc.message,
            status_code=exc.status_code,
            details=exc.details,
        )

    @app.exception_handler(StarletteHTTPException)
    async def _handle_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = {
            400: "bad_request",
            401: "unauthorized",
            403: "forbidden",
            404: "not_found",
            405: "method_not_allowed",
            409: "conflict",
            422: "validation_error",
            429: "too_many_requests",
        }.get(exc.status_code, "http_error")
        detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
        headers = getattr(exc, "headers", None)
        return _json_error(code, detail, status_code=exc.status_code, headers=headers)

    @app.exception_handler(RequestValidationError)
    async def _handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = {
            "errors": [
                {
                    "location": list(error.get("loc", ())),
                    "message": error.get("msg", ""),
                    "type": error.get("type", ""),
                }
                for error in exc.errors()
            ]
        }
        return _json_error(
            "validation_error",
            "Request validation failed",
            status_code=422,
            details=details,
        )

    @app.exception_handler(Exception)
    async def _handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception(
            "unhandled_exception",
            extra={"path": request.url.path, "method": request.method},
        )
        return _json_error(
            "internal_server_error",
            "An unexpected error occurred",
            status_code=500,
        )
