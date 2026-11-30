"""Safety hooks shared by every pytest selection in the API project."""

from __future__ import annotations

import os

import pytest

from app.db.test_database_guard import validate_test_database


def pytest_sessionstart(session: pytest.Session) -> None:
    """Guard even selectively invoked tests before any test can connect."""

    del session
    test_database_url = os.getenv("TEST_DATABASE_URL")
    if test_database_url:
        validate_test_database(test_database_url)
