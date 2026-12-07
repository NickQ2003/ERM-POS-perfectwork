"""Typed application configuration loaded from the environment.

All runtime configuration is injected through environment variables prefixed with
``APP_``. No secret is ever stored in the repository: the default values below are
development-friendly placeholders and the database URL is intentionally optional so
the process can boot (and expose ``/health``) even when no database is configured.
"""

from __future__ import annotations

import re
from enum import StrEnum
from functools import lru_cache
from typing import Annotated, Any

from pydantic import AliasChoices, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

ENV_PREFIX = "APP_"


class Environment(StrEnum):
    """Deployment environments handled by the API."""

    development = "development"
    test = "test"
    staging = "staging"
    production = "production"


class LogFormat(StrEnum):
    """Supported structured log encodings."""

    json = "json"
    console = "console"


class Settings(BaseSettings):
    """Runtime settings for the API process."""

    model_config = SettingsConfigDict(
        env_prefix=ENV_PREFIX,
        env_file=(".env",),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
        populate_by_name=True,
    )

    # --- Application metadata -------------------------------------------------
    app_name: str = "AdminGranFormato API"
    app_version: str = "0.1.0"
    environment: Environment = Environment.development
    debug: bool = False
    api_v1_prefix: str = "/api/v1"

    # --- Database -------------------------------------------------------------
    database_url: str | None = Field(
        default=None,
        validation_alias=AliasChoices("APP_DATABASE_URL", "DATABASE_URL"),
    )
    database_echo: bool = False
    database_pool_size: int = 5
    database_max_overflow: int = 10
    database_pool_recycle_seconds: int = 1800
    database_connect_timeout_seconds: float = 5.0
    readiness_timeout_seconds: float = 2.0
    inventory_reservations_enabled: bool = True
    test_stock_confirmation_enabled: bool = False
    pos_cash_enabled: bool = False
    pos_inventory_enabled: bool = False
    pos_orders_enabled: bool = False

    @property
    def pos_stock_checkout_enabled(self) -> bool:
        return (
            self.environment == Environment.test
            and self.test_stock_confirmation_enabled
            and self.pos_cash_enabled
            and self.pos_inventory_enabled
            and self.pos_orders_enabled
            and self.inventory_reservations_enabled
        )

    # --- Login abuse protection ----------------------------------------------
    login_rate_limit_window_seconds: int = Field(default=900, ge=1, le=86400)
    login_rate_limit_account_attempts: int = Field(default=10, ge=1, le=10000)
    login_rate_limit_ip_attempts: int = Field(default=100, ge=1, le=100000)
    login_rate_limit_secret: str | None = Field(default=None, repr=False, min_length=32)

    # --- Observability --------------------------------------------------------
    log_level: str = "INFO"
    log_format: LogFormat = LogFormat.json
    log_include_request_path: bool = True

    # --- HTTP -----------------------------------------------------------------
    cors_allow_origins: Annotated[list[str], NoDecode] = Field(default_factory=list)
    cors_allow_credentials: bool = False
    trusted_hosts: Annotated[list[str], NoDecode] = Field(default_factory=list)

    @field_validator("database_url", mode="before")
    @classmethod
    def _normalize_database_url(cls, value: Any) -> Any:
        """Accept common URL spellings and force the asyncpg SQLAlchemy dialect.

        ``DATABASE_URL`` (without the ``APP_`` prefix) is also accepted because
        the repository-level Docker Compose injects that variable name. Any
        PostgreSQL spelling (``postgresql://``, ``postgres://``,
        ``postgresql+psycopg://``) is rewritten to ``postgresql+asyncpg://``.
        """

        if value is None or value == "":
            return None
        if not isinstance(value, str):
            return value
        url = value.strip()
        if url.startswith("postgres://"):
            url = url.replace("postgres://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql://"):
            url = url.replace("postgresql://", "postgresql+asyncpg://", 1)
        elif url.startswith("postgresql+"):
            # Any other driver (psycopg, psycopg2, ...) is replaced by asyncpg.
            url = re.sub(r"^postgresql\+[^:]+://", "postgresql+asyncpg://", url, count=1)
        return url

    @field_validator("database_url")
    @classmethod
    def _validate_database_url(cls, value: str | None) -> str | None:
        if value is None or value == "":
            return None
        if not value.startswith("postgresql+asyncpg://"):
            raise ValueError(
                "APP_DATABASE_URL must use the 'postgresql+asyncpg://' SQLAlchemy dialect"
            )
        return value

    @field_validator("log_level")
    @classmethod
    def _validate_log_level(cls, value: str) -> str:
        allowed = {"CRITICAL", "ERROR", "WARNING", "INFO", "DEBUG", "NOTSET"}
        upper = value.upper()
        if upper not in allowed:
            raise ValueError(f"APP_LOG_LEVEL must be one of {sorted(allowed)}")
        return upper

    @field_validator("cors_allow_origins", "trusted_hosts", mode="before")
    @classmethod
    def _split_csv(cls, value: Any) -> Any:
        """Allow comma separated environment values for list settings."""
        if isinstance(value, str):
            items = [item.strip() for item in value.split(",")]
            return [item for item in items if item]
        return value

    @model_validator(mode="after")
    def _production_requires_database(self) -> Settings:
        if self.environment is Environment.production and not self.database_url:
            raise ValueError("APP_DATABASE_URL is required when APP_ENVIRONMENT=production")
        if self.environment is Environment.production and not self.login_rate_limit_secret:
            raise ValueError(
                "APP_LOGIN_RATE_LIMIT_SECRET is required when APP_ENVIRONMENT=production"
            )
        if self.environment is Environment.production and (
            not self.trusted_hosts or any("*" in host for host in self.trusted_hosts)
        ):
            raise ValueError(
                "APP_TRUSTED_HOSTS must contain explicit hosts without wildcards "
                "when APP_ENVIRONMENT=production"
            )
        return self

    @property
    def is_sqlite(self) -> bool:
        """True when the configured database is SQLite (used by unit tests)."""
        database_url = self.database_url
        return database_url is not None and database_url.startswith("sqlite")


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the process-wide settings instance (cached)."""

    return Settings()
