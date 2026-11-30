"""Safety checks for destructive integration-test database operations."""

from __future__ import annotations

import pytest

from app.db.test_database_guard import validate_migration_database, validate_test_database

VALID_URL = "postgresql+asyncpg://test:test@localhost:5432/identity_test"


def test_guard_fails_closed_without_explicit_opt_in() -> None:
    with pytest.raises(RuntimeError, match="ALLOW_DESTRUCTIVE_TEST_DB=1"):
        validate_test_database(VALID_URL, {})


@pytest.mark.parametrize(
    "database_url",
    [
        "postgresql+asyncpg://test:test@localhost:5432/app",
        "sqlite:///identity_test",
    ],
)
def test_guard_rejects_non_dedicated_or_non_postgres_database(database_url: str) -> None:
    with pytest.raises(RuntimeError, match="require PostgreSQL database 'identity_test'"):
        validate_test_database(database_url, {"ALLOW_DESTRUCTIVE_TEST_DB": "1"})


def test_guard_accepts_explicit_opt_in_for_dedicated_database() -> None:
    validate_test_database(VALID_URL, {"ALLOW_DESTRUCTIVE_TEST_DB": "1"})


@pytest.mark.parametrize(
    "migration_url",
    [
        "postgresql+asyncpg://other:test@localhost:5432/identity_test",
        "postgresql+asyncpg://test:test@otherhost:5432/identity_test",
        "postgresql+asyncpg://test:test@localhost:5433/identity_test",
        "postgresql+asyncpg://test:test@localhost:5432/other_db",
    ],
)
def test_migration_guard_rejects_mismatch_without_leaking_credentials(
    migration_url: str,
) -> None:
    with pytest.raises(RuntimeError) as error:
        validate_migration_database(migration_url, VALID_URL, {"ALLOW_DESTRUCTIVE_TEST_DB": "1"})

    assert "differs" in str(error.value)
    assert "test:test" not in str(error.value)


def test_migration_guard_requires_opt_in_for_matching_url() -> None:
    with pytest.raises(RuntimeError, match="ALLOW_DESTRUCTIVE_TEST_DB=1"):
        validate_migration_database(VALID_URL, VALID_URL, {})


def test_migration_guard_accepts_matching_url_with_opt_in() -> None:
    validate_migration_database(VALID_URL, VALID_URL, {"ALLOW_DESTRUCTIVE_TEST_DB": "1"})
