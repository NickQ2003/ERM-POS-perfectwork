"""Tests for typed configuration."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.core.config import Environment, Settings


def test_settings_read_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("APP_ENVIRONMENT", "staging")
    monkeypatch.setenv("APP_LOG_LEVEL", "debug")
    monkeypatch.setenv("APP_CORS_ALLOW_ORIGINS", "http://a.test,http://b.test")

    settings = Settings()

    assert settings.environment is Environment.staging
    assert settings.log_level == "DEBUG"
    assert settings.cors_allow_origins == ["http://a.test", "http://b.test"]


def test_settings_reject_invalid_database_url() -> None:
    with pytest.raises(ValidationError):
        Settings(database_url="mysql://app:app@localhost/app")


def test_production_requires_database_url() -> None:
    with pytest.raises(ValidationError):
        Settings(environment=Environment.production, database_url=None)


def test_production_requires_dedicated_login_rate_limit_secret() -> None:
    with pytest.raises(ValidationError, match="APP_LOGIN_RATE_LIMIT_SECRET"):
        Settings(
            environment=Environment.production,
            database_url="postgresql+asyncpg://user:pass@localhost/app",
        )


def test_production_requires_explicit_trusted_hosts() -> None:
    with pytest.raises(ValidationError, match="APP_TRUSTED_HOSTS"):
        Settings(
            environment=Environment.production,
            database_url="postgresql+asyncpg://user:pass@localhost/app",
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        )


def test_production_accepts_explicit_trusted_hosts() -> None:
    settings = Settings(
        environment=Environment.production,
        database_url="postgresql+asyncpg://user:pass@localhost/app",
        login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
        trusted_hosts=["admin.example.com", "api"],
    )

    assert settings.trusted_hosts == ["admin.example.com", "api"]


@pytest.mark.parametrize("host", ["*", "*.example.com"])
def test_production_rejects_wildcard_trusted_hosts(host: str) -> None:
    with pytest.raises(ValidationError, match="APP_TRUSTED_HOSTS"):
        Settings(
            environment=Environment.production,
            database_url="postgresql+asyncpg://user:pass@localhost/app",
            login_rate_limit_secret="integration-test-rate-limit-secret-32-bytes",
            trusted_hosts=[host],
        )


def test_login_rate_limit_secret_is_configurable_and_not_in_settings_repr(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("APP_LOGIN_RATE_LIMIT_SECRET", "test-only-secret-value-that-is-long-enough")

    settings = Settings(environment=Environment.development)

    assert settings.login_rate_limit_secret == "test-only-secret-value-that-is-long-enough"
    assert "test-only-secret-value-that-is-long-enough" not in repr(settings)


def test_non_production_can_start_without_login_rate_limit_secret() -> None:
    assert Settings(environment=Environment.test).login_rate_limit_secret is None


def test_database_url_is_optional_outside_production() -> None:
    settings = Settings(environment=Environment.development, database_url=None)

    assert settings.database_url is None
    assert settings.is_sqlite is False


def test_plain_database_url_is_normalized(monkeypatch: pytest.MonkeyPatch) -> None:
    """The repository-level compose injects DATABASE_URL without the APP_ prefix."""

    monkeypatch.setenv("DATABASE_URL", "postgresql://app:app@db:5432/app")

    settings = Settings()

    assert settings.database_url == "postgresql+asyncpg://app:app@db:5432/app"


def test_database_url_with_another_driver_is_rewritten(monkeypatch: pytest.MonkeyPatch) -> None:
    """A sync driver (psycopg) is rewritten to the asyncpg dialect."""

    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://app:app@db:5432/app")

    settings = Settings()

    assert settings.database_url == "postgresql+asyncpg://app:app@db:5432/app"


def test_app_prefixed_database_url_wins(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql://legacy:legacy@db:5432/legacy")
    monkeypatch.setenv("APP_DATABASE_URL", "postgresql+asyncpg://app:app@db:5432/app")

    settings = Settings()

    assert settings.database_url == "postgresql+asyncpg://app:app@db:5432/app"
