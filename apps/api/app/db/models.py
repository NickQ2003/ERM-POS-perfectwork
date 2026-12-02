"""Technical (non-business) tables owned by the foundation layer.

These tables describe infrastructure concerns only. No business rule of
PerfectWork/Supercupos is encoded here; domain tables are added by the
sprint-specific migrations that follow this foundation.
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class AppMetadata(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Metadata about the deployed application/schema."""

    __tablename__ = "app_metadata"

    service_name: Mapped[str] = mapped_column(String(100), nullable=False)
    schema_version: Mapped[str] = mapped_column(String(50), nullable=False)
    deployed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class IdempotencyKey(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Store for idempotency keys used by critical write operations.

    The unique constraint on ``(scope, idempotency_key)`` guarantees that a
    retried request cannot execute a critical operation twice.
    """

    __tablename__ = "idempotency_keys"
    __table_args__ = (
        UniqueConstraint("scope", "idempotency_key", name="uq_idempotency_keys_scope_key"),
        Index("ix_idempotency_keys_created_at", "created_at"),
    )

    scope: Mapped[str] = mapped_column(String(100), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(255), nullable=False)
    request_fingerprint: Mapped[str | None] = mapped_column(String(128), nullable=True)
    response_status: Mapped[int | None] = mapped_column(Integer, nullable=True)
    response_body: Mapped[dict[str, object] | None] = mapped_column(JSON, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Party(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "parties"
    party_type: Mapped[str] = mapped_column(String(20), nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)


class Company(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "companies"
    party_id: Mapped[object] = mapped_column(ForeignKey("parties.id"), nullable=False, unique=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)


class Location(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "locations"
    company_id: Mapped[object | None] = mapped_column(ForeignKey("companies.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)


class EntityCreationAudit(UUIDPrimaryKeyMixin, Base):
    """Append-only audit record for owner-created initial entities."""

    __tablename__ = "entity_creation_audit"

    entity_type: Mapped[str] = mapped_column(String(30), nullable=False)
    entity_id: Mapped[object] = mapped_column(String(36), nullable=False)
    actor_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class OperationAuditEvent(Base):
    """Minimal append-only audit metadata for selected business mutations."""

    __tablename__ = "operation_audit_events"
    __table_args__ = (
        UniqueConstraint(
            "action", "resource_type", "resource_id", name="uq_operation_audit_event_resource"
        ),
        Index("ix_operation_audit_company_time", "company_id", "occurred_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid(), primary_key=True, default=uuid4)
    action: Mapped[str] = mapped_column(String(50), nullable=False)
    actor_id: Mapped[UUID] = mapped_column(Uuid(), nullable=False)
    resource_type: Mapped[str] = mapped_column(String(50), nullable=False)
    resource_id: Mapped[UUID] = mapped_column(Uuid(), nullable=False)
    company_id: Mapped[UUID] = mapped_column(Uuid(), nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"),)
    party_id: Mapped[object | None] = mapped_column(ForeignKey("parties.id"), nullable=True)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    password_hash: Mapped[str] = mapped_column(String(512), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class Role(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "roles"
    name: Mapped[str] = mapped_column(String(100), nullable=False, unique=True)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Permission(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "permissions"
    __table_args__ = (
        UniqueConstraint("resource", "action", name="uq_permissions_resource_action"),
    )
    resource: Mapped[str] = mapped_column(String(100), nullable=False)
    action: Mapped[str] = mapped_column(String(50), nullable=False)


class UserRole(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "user_roles"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "role_id", "scope_type", "scope_id", name="uq_user_roles_scope"
        ),
    )
    user_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    role_id: Mapped[object] = mapped_column(ForeignKey("roles.id"), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(20), nullable=False, default="global")
    scope_id: Mapped[str | None] = mapped_column(String(36), nullable=True)


class RolePermission(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "role_permissions"
    __table_args__ = (
        UniqueConstraint(
            "role_id", "permission_id", "scope_type", name="uq_role_permissions_scope"
        ),
    )
    role_id: Mapped[object] = mapped_column(ForeignKey("roles.id"), nullable=False)
    permission_id: Mapped[object] = mapped_column(ForeignKey("permissions.id"), nullable=False)
    scope_type: Mapped[str] = mapped_column(String(20), nullable=False, default="global")


class PermissionOverride(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "permission_overrides"
    user_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    permission_id: Mapped[object] = mapped_column(ForeignKey("permissions.id"), nullable=False)
    granted: Mapped[bool] = mapped_column(Boolean, nullable=False)
    scope_type: Mapped[str] = mapped_column(String(20), nullable=False)
    scope_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    changed_by: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)


class AuthSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    user_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PosSite(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pos_sites"
    __table_args__ = (UniqueConstraint("company_id", "name", name="uq_pos_sites_company_name"),)

    company_id: Mapped[object] = mapped_column(ForeignKey("companies.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class PosAssignment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pos_assignments"
    __table_args__ = (UniqueConstraint("user_id", "site_id", name="uq_pos_assignments_user_site"),)

    user_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    site_id: Mapped[object] = mapped_column(ForeignKey("pos_sites.id"), nullable=False)
    profile: Mapped[str] = mapped_column(String(100), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class PosSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pos_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    user_id: Mapped[object] = mapped_column(ForeignKey("users.id"), nullable=False)
    site_id: Mapped[object] = mapped_column(ForeignKey("pos_sites.id"), nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


__all__ = [
    "AppMetadata",
    "AuthSession",
    "Company",
    "EntityCreationAudit",
    "IdempotencyKey",
    "Location",
    "OperationAuditEvent",
    "Party",
    "Permission",
    "PermissionOverride",
    "PosAssignment",
    "PosSession",
    "PosSite",
    "Role",
    "RolePermission",
    "User",
    "UserRole",
]
