"""Database-backed RBAC checks and scope matching."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable
from uuid import UUID

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    Company,
    Permission,
    PermissionOverride,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.db.session import get_session


def scope_matches(
    grant_type: str,
    grant_id: str | UUID | None,
    requested_type: str,
    requested_id: str | UUID | None,
) -> bool:
    if grant_type == "global":
        return True
    return (
        grant_type == requested_type == "company"
        and grant_id is not None
        and requested_id is not None
        and str(grant_id) == str(requested_id)
    )


def resolve_overrides(overrides: Iterable[bool], granted: bool) -> bool:
    """Deny wins among applicable overrides, independent of database row order."""
    values = tuple(overrides)
    if False in values:
        return False
    if True in values:
        return True
    return granted


async def has_permission(
    session: AsyncSession,
    user: User,
    resource: str,
    action: str,
    scope_type: str = "global",
    scope_id: str | None = None,
) -> bool:
    if scope_type == "company":
        try:
            company_id = UUID(str(scope_id))
        except (ValueError, TypeError, AttributeError):
            return False
        if (
            scope_id is None
            or await session.scalar(select(Company.id).where(Company.id == company_id)) is None
        ):
            return False
    elif scope_type != "global" or scope_id is not None:
        return False

    owner = await session.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == user.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            Role.name == "owner",
            Role.is_system.is_(True),
        )
    )
    if owner is not None:
        return True
    role_grants = await session.execute(
        select(UserRole.scope_type, UserRole.scope_id, RolePermission.scope_type)
        .join(RolePermission, RolePermission.role_id == UserRole.role_id)
        .join(Permission, Permission.id == RolePermission.permission_id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == user.id,
            Permission.resource == resource,
            Permission.action == action,
            Role.name != "owner",
        )
    )
    granted = any(
        scope_matches(user_scope, user_id, scope_type, scope_id)
        and (role_scope == "global" or (role_scope == "company" and scope_type == "company"))
        for user_scope, user_id, role_scope in role_grants
    )
    overrides = await session.execute(
        select(
            PermissionOverride.granted,
            PermissionOverride.scope_type,
            PermissionOverride.scope_id,
        )
        .join(Permission, Permission.id == PermissionOverride.permission_id)
        .where(
            PermissionOverride.user_id == user.id,
            Permission.resource == resource,
            Permission.action == action,
        )
    )
    applicable = [
        value
        for value, override_scope, override_id in overrides
        if scope_matches(override_scope, override_id, scope_type, scope_id)
    ]
    return resolve_overrides(applicable, granted)


__all__ = ["has_permission", "require_permission", "scope_matches"]


def require_permission(resource: str, action: str) -> Callable[..., Awaitable[User]]:
    from app.modules.identity.router import current_user

    async def dependency(
        user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
    ) -> User:
        if not await has_permission(session, user, resource, action):
            raise HTTPException(403, "Permission denied")
        return user

    return dependency
