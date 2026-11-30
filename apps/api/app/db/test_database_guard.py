"""Fail-closed guard for tests and migrations using the integration database.

This is an accident-prevention check, not proof that a database is ephemeral.
"""

from __future__ import annotations

import os

from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import ArgumentError

OPT_IN_VARIABLE = "ALLOW_DESTRUCTIVE_TEST_DB"
REQUIRED_DATABASE_NAME = "identity_test"


def validate_test_database(database_url: str, environ: dict[str, str] | None = None) -> None:
    """Require explicit opt-in and the dedicated database name before DB tests run."""

    variables = os.environ if environ is None else environ
    if variables.get(OPT_IN_VARIABLE) != "1":
        raise RuntimeError(
            f"Database tests/migrations can destroy data; set {OPT_IN_VARIABLE}=1 "
            "only for a disposable, isolated database."
        )

    try:
        url = make_url(database_url)
    except (ArgumentError, TypeError, ValueError) as error:
        raise RuntimeError("TEST_DATABASE_URL is not a valid database URL") from error

    if url.get_backend_name() != "postgresql" or url.database != REQUIRED_DATABASE_NAME:
        raise RuntimeError(
            f"Destructive database tests require PostgreSQL database "
            f"'{REQUIRED_DATABASE_NAME}'."
        )


def validate_migration_database(
    migration_url: str,
    test_database_url: str,
    environ: dict[str, str] | None = None,
) -> None:
    """Allow online migration only to the explicitly configured test target."""

    variables = os.environ if environ is None else environ
    if variables.get(OPT_IN_VARIABLE) != "1":
        raise RuntimeError(
            f"Test database migrations can destroy data; set {OPT_IN_VARIABLE}=1 "
            "only for a disposable, isolated database."
        )

    try:
        target = make_url(test_database_url)
        migration = make_url(migration_url)
    except (ArgumentError, TypeError, ValueError) as error:
        raise RuntimeError("Database URL is invalid") from error

    def identity(url: URL) -> tuple[str | None, str | None, int, str | None]:
        return (
            url.host.lower() if url.host else None,
            url.database,
            url.port or 5432,
            url.username,
        )

    if identity(migration) != identity(target):
        raise RuntimeError(
            "Online migration target differs from TEST_DATABASE_URL "
            "(server, database, or user mismatch)."
        )
