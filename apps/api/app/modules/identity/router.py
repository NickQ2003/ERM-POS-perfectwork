"""Authentication endpoints backed by revocable, hashed opaque sessions."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Generic, TypeVar
from uuid import UUID

import anyio
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    AuthSession,
    Company,
    Permission,
    PosSession,
    Role,
    RolePermission,
    User,
    UserRole,
)
from app.db.session import get_session
from app.modules.identity.permissions import has_permission, require_permission
from app.modules.identity.rate_limit import enforce_login_rate_limit
from app.modules.identity.security import (
    DUMMY_PASSWORD_HASH,
    hash_password,
    new_session_token,
    normalize_email,
    token_digest,
    verify_password,
)

router = APIRouter(tags=["identity"])
bearer = HTTPBearer(auto_error=False)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class UserView(BaseModel):
    id: str
    email: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_at: datetime
    user: UserView


class CreateUserRequest(BaseModel):
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=12, max_length=1024)
    role_id: UUID


class CreateRoleRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100, pattern=r"^[a-z][a-z0-9_-]*$")
    description: str | None = Field(default=None, max_length=500)
    permission_ids: list[UUID] = Field(max_length=100)


class RoleView(BaseModel):
    id: str
    name: str
    description: str | None


class PermissionCatalogItem(BaseModel):
    id: str
    resource: str
    action: str
    assignable: bool


class UpdateUserRequest(BaseModel):
    email: str | None = Field(default=None, min_length=3, max_length=320)
    password: str | None = Field(default=None, min_length=12, max_length=1024)
    is_active: bool | None = None


class UpdateRoleRequest(BaseModel):
    description: str | None = Field(default=None, max_length=500)


class UserRoleRequest(BaseModel):
    role_id: str
    scope_type: str = Field(default="global", pattern=r"^(global|company|stage)$")
    scope_id: str | None = Field(default=None, max_length=36)


class RolePermissionRequest(BaseModel):
    permission_id: str
    scope_type: str = Field(default="global", pattern=r"^(global|company|stage)$")


class UserRoleView(BaseModel):
    id: str
    user_id: str
    role_id: str
    role_name: str
    scope_type: str
    scope_id: str | None


class RolePermissionView(BaseModel):
    id: str
    role_id: str
    permission_id: str
    resource: str
    action: str
    scope_type: str


PageItem = TypeVar("PageItem")


class Page(BaseModel, Generic[PageItem]):
    items: list[PageItem]
    total: int
    limit: int
    offset: int


async def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: AsyncSession = Depends(get_session),
) -> User:
    if credentials is None:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    user = await session.scalar(
        select(User)
        .join(AuthSession, AuthSession.user_id == User.id)
        .where(
            AuthSession.token_hash == token_digest(credentials.credentials),
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > datetime.now(UTC),
            User.is_active.is_(True),
        )
    )
    if user is None:
        raise HTTPException(
            401, "Invalid or expired session", headers={"WWW-Authenticate": "Bearer"}
        )
    return user


@router.post("/auth/login", response_model=LoginResponse)
async def login(
    payload: LoginRequest,
    request: Request,
    # Commit the session before the client can use the returned token.
    session: AsyncSession = Depends(get_session, scope="function"),
) -> LoginResponse:
    email = normalize_email(payload.email)
    await enforce_login_rate_limit(session, request, email, request.app.state.settings)
    # The same row lock is taken by password/status mutations. The rate limiter
    # commits before this point, so its transaction cannot invert that lock order.
    user = await session.scalar(select(User).where(User.email == email).with_for_update())
    if user is None or not user.is_active:
        await anyio.to_thread.run_sync(verify_password, payload.password, DUMMY_PASSWORD_HASH)
        raise HTTPException(
            401, "Invalid email or password", headers={"WWW-Authenticate": "Bearer"}
        )
    if not await anyio.to_thread.run_sync(verify_password, payload.password, user.password_hash):
        raise HTTPException(
            401, "Invalid email or password", headers={"WWW-Authenticate": "Bearer"}
        )
    token = new_session_token()
    expires = datetime.now(UTC) + timedelta(hours=12)
    session.add(AuthSession(token_hash=token_digest(token), user_id=user.id, expires_at=expires))
    return LoginResponse(
        access_token=token, expires_at=expires, user=UserView(id=str(user.id), email=user.email)
    )


@router.post("/auth/logout", status_code=204, response_class=Response)
async def logout(
    user: User = Depends(current_user),
    credentials: HTTPAuthorizationCredentials = Depends(bearer),
    session: AsyncSession = Depends(get_session),
) -> Response:
    auth_session = await session.scalar(
        select(AuthSession).where(
            AuthSession.token_hash == token_digest(credentials.credentials),
            AuthSession.user_id == user.id,
            AuthSession.revoked_at.is_(None),
        )
    )
    if auth_session is not None:
        auth_session.revoked_at = datetime.now(UTC)
    return Response(status_code=204)


@router.get("/auth/me", response_model=UserView)
async def me(user: User = Depends(current_user)) -> UserView:
    return UserView(id=str(user.id), email=user.email)


@router.get("/companies")
async def list_companies(
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, str]]:
    companies = (await session.scalars(select(Company).order_by(Company.name, Company.id))).all()
    if await _is_global_owner(actor, session):
        return [{"id": str(company.id), "name": company.name} for company in companies]

    visible: list[dict[str, str]] = []
    for company in companies:
        company_id = str(company.id)
        if await has_permission(session, actor, "cash", "read", "company", company_id):
            visible.append({"id": company_id, "name": company.name})
    return visible


async def _require_global_owner(actor: User, session: AsyncSession) -> None:
    if await _is_global_owner(actor, session):
        return
    raise HTTPException(403, "Global owner access required")


async def _is_global_owner(actor: User, session: AsyncSession) -> bool:
    owner = await session.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == actor.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            Role.name == "owner",
            Role.is_system.is_(True),
        )
    )
    return owner is not None


@router.get("/users", response_model=list[UserView])
async def list_users(
    _: User = Depends(require_permission("users", "read")),
    session: AsyncSession = Depends(get_session),
) -> list[UserView]:
    users = (await session.scalars(select(User).order_by(User.email))).all()
    return [UserView(id=str(user.id), email=user.email) for user in users]


@router.post("/users", response_model=UserView, status_code=201)
async def create_user(
    payload: CreateUserRequest,
    actor: User = Depends(require_permission("users", "create")),
    session: AsyncSession = Depends(get_session),
) -> UserView:
    await _require_owner(actor, session)
    email = normalize_email(payload.email)
    if await session.scalar(select(User.id).where(User.email == email)) is not None:
        raise HTTPException(409, "Email already exists")
    role = await session.scalar(
        select(Role).where(Role.id == payload.role_id).with_for_update(read=True)
    )
    if role is None or role.name in {"owner", "owner_dev"} or role.is_system:
        raise HTTPException(422, "A delegable role is required")
    password_hash = await anyio.to_thread.run_sync(hash_password, payload.password)
    user_id = await session.scalar(
        insert(User)
        .values(email=email, password_hash=password_hash, is_active=True)
        .on_conflict_do_nothing(index_elements=[User.email])
        .returning(User.id)
    )
    if user_id is None:
        raise HTTPException(409, "Email already exists")
    session.add(UserRole(user_id=user_id, role_id=role.id, scope_type="global"))
    await session.flush()
    return UserView(id=str(user_id), email=email)


@router.patch("/users/{user_id}", response_model=UserView)
async def update_user(
    user_id: str,
    payload: UpdateUserRequest,
    actor: User = Depends(require_permission("users", "update")),
    session: AsyncSession = Depends(get_session),
) -> UserView:
    await _require_owner(actor, session)
    # Always lock the target user before the stable owner-role lock used below.
    user = await session.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise HTTPException(404, "User not found")
    values = payload.model_dump(exclude_unset=True)
    if "email" in values:
        email = normalize_email(values["email"])
        duplicate = await session.scalar(
            select(User.id).where(User.email == email, User.id != user.id)
        )
        if duplicate is not None:
            raise HTTPException(409, "Email already exists")
        user.email = email
    if values.get("password") is not None:
        user.password_hash = await anyio.to_thread.run_sync(hash_password, values["password"])
        await session.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
        await session.execute(
            update(PosSession)
            .where(PosSession.user_id == user.id, PosSession.revoked_at.is_(None))
            .values(revoked_at=datetime.now(UTC))
        )
    if "is_active" in values:
        if values["is_active"] is False:
            await _prevent_last_owner_change(session, user.id)
            user.is_active = False
            await session.execute(
                update(AuthSession)
                .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
                .values(revoked_at=datetime.now(UTC))
            )
            await session.execute(
                update(PosSession)
                .where(PosSession.user_id == user.id, PosSession.revoked_at.is_(None))
                .values(revoked_at=datetime.now(UTC))
            )
        else:
            user.is_active = values["is_active"]
    return UserView(id=str(user.id), email=user.email)


@router.delete("/users/{user_id}", status_code=204, response_class=Response)
async def deactivate_user(
    user_id: str,
    actor: User = Depends(require_permission("users", "delete")),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await _require_owner(actor, session)
    user = await session.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise HTTPException(404, "User not found")
    await _prevent_last_owner_change(session, user.id)
    user.is_active = False
    await session.execute(
        update(AuthSession)
        .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    await session.execute(
        update(PosSession)
        .where(PosSession.user_id == user.id, PosSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    return Response(status_code=204)


async def _require_owner(actor: User, session: AsyncSession) -> None:
    owner = await session.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == actor.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            Role.name == "owner",
            Role.is_system.is_(True),
        )
    )
    if owner is None:
        raise HTTPException(403, "Only a global owner may change role grants")


async def _prevent_last_owner_change(session: AsyncSession, target_id: object) -> None:
    # Locking the stable owner role serializes concurrent removals/disablements.
    owner_role = await session.scalar(select(Role).where(Role.name == "owner").with_for_update())
    if owner_role is None:
        return
    is_global_owner = await session.scalar(
        select(UserRole.id).where(
            UserRole.user_id == target_id,
            UserRole.role_id == owner_role.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
        )
    )
    if is_global_owner is None:
        return
    count = await session.scalar(
        select(func.count())
        .select_from(UserRole)
        .join(User, User.id == UserRole.user_id)
        .where(
            UserRole.role_id == owner_role.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            User.is_active.is_(True),
        )
    )
    if count is not None and count <= 1:
        raise HTTPException(409, "Cannot remove or disable the last active owner")


@router.get("/roles", response_model=list[RoleView])
async def list_roles(
    _: User = Depends(require_permission("roles", "read")),
    session: AsyncSession = Depends(get_session),
) -> list[RoleView]:
    roles = (await session.scalars(select(Role).order_by(Role.name))).all()
    return [
        RoleView(id=str(role.id), name=role.name, description=role.description) for role in roles
    ]


@router.post("/roles", response_model=RoleView, status_code=201)
async def create_role(
    payload: CreateRoleRequest,
    actor: User = Depends(require_permission("roles", "create")),
    session: AsyncSession = Depends(get_session),
) -> RoleView:
    await _require_owner(actor, session)
    if payload.name in {"owner", "owner_dev"}:
        raise HTTPException(409, "Reserved role name")
    if await session.scalar(select(Role.id).where(Role.name == payload.name)) is not None:
        raise HTTPException(409, "Role already exists")
    permissions = (
        (
            await session.scalars(
                select(Permission).where(Permission.id.in_(payload.permission_ids))
            )
        ).all()
        if payload.permission_ids
        else []
    )
    if len(permissions) != len(payload.permission_ids):
        raise HTTPException(422, "One or more permissions do not exist")
    if any(
        not _permission_assignable(permission.resource, permission.action)
        for permission in permissions
    ):
        raise HTTPException(422, "One or more permissions are not assignable")
    role_id = await session.scalar(
        insert(Role)
        .values(name=payload.name, description=payload.description, is_system=False)
        .on_conflict_do_nothing(index_elements=[Role.name])
        .returning(Role.id)
    )
    if role_id is None:
        raise HTTPException(409, "Role already exists")
    session.add_all(
        [
            RolePermission(role_id=role_id, permission_id=permission.id, scope_type="global")
            for permission in permissions
        ]
    )
    await session.flush()
    return RoleView(id=str(role_id), name=payload.name, description=payload.description)


def _permission_assignable(resource: str, action: str) -> bool:
    return (resource, action) in {
        ("users", "read"),
        ("roles", "read"),
        ("cash", "read"),
    }


@router.get("/permissions/catalog", response_model=list[PermissionCatalogItem])
async def permissions_catalog(
    actor: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> list[PermissionCatalogItem]:
    await _require_global_owner(actor, session)
    permissions = (
        await session.scalars(select(Permission).order_by(Permission.resource, Permission.action))
    ).all()
    return [
        PermissionCatalogItem(
            id=str(permission.id),
            resource=permission.resource,
            action=permission.action,
            assignable=_permission_assignable(permission.resource, permission.action),
        )
        for permission in permissions
    ]


@router.patch("/roles/{role_id}", response_model=RoleView)
async def update_role(
    role_id: str,
    payload: UpdateRoleRequest,
    _: User = Depends(require_permission("roles", "update")),
    session: AsyncSession = Depends(get_session),
) -> RoleView:
    role = await session.get(Role, role_id)
    if role is None:
        raise HTTPException(404, "Role not found")
    if role.is_system:
        raise HTTPException(409, "System roles cannot be edited")
    role.description = payload.description
    return RoleView(id=str(role.id), name=role.name, description=role.description)


@router.delete("/roles/{role_id}", status_code=204, response_class=Response)
async def delete_role(
    role_id: str,
    _: User = Depends(require_permission("roles", "delete")),
    session: AsyncSession = Depends(get_session),
) -> Response:
    role = await session.scalar(select(Role).where(Role.id == role_id).with_for_update())
    if role is None:
        raise HTTPException(404, "Role not found")
    if role.is_system or role.name == "owner":
        raise HTTPException(409, "System and owner roles cannot be deleted")
    attached = await session.scalar(select(UserRole.id).where(UserRole.role_id == role.id).limit(1))
    if attached is not None:
        raise HTTPException(409, "Role is assigned to users")
    await session.delete(role)
    return Response(status_code=204)


@router.post("/users/{user_id}/roles", status_code=201)
async def assign_user_role(
    user_id: str,
    payload: UserRoleRequest,
    actor: User = Depends(require_permission("users", "update")),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str | None]:
    await _require_owner(actor, session)
    user = await session.scalar(select(User).where(User.id == user_id).with_for_update())
    role = await session.get(Role, payload.role_id)
    if user is None or role is None:
        raise HTTPException(404, "User or role not found")
    if role.name in {"owner", "owner_dev"} or role.is_system:
        raise HTTPException(409, "Reserved roles cannot be assigned from the console")
    if payload.scope_type == "global" and payload.scope_id is not None:
        raise HTTPException(422, "Global role assignments cannot have a scope_id")
    if payload.scope_type != "global" and payload.scope_id is None:
        raise HTTPException(422, "Scoped role assignments require a scope_id")
    if payload.scope_type == "stage":
        raise HTTPException(422, "Stage-scoped assignments are not supported")
    if payload.scope_type == "company":
        try:
            company_id = UUID(payload.scope_id or "")
        except ValueError as error:
            raise HTTPException(422, "Invalid company scope_id") from error
        if await session.get(Company, company_id) is None:
            raise HTTPException(422, "Company scope_id does not exist")
    existing = await session.scalar(
        select(UserRole.id).where(
            UserRole.user_id == user.id,
            UserRole.role_id == role.id,
            UserRole.scope_type == payload.scope_type,
            UserRole.scope_id == payload.scope_id,
        )
    )
    if existing is not None:
        raise HTTPException(409, "Role assignment already exists")
    assignment = UserRole(
        user_id=user.id, role_id=role.id, scope_type=payload.scope_type, scope_id=payload.scope_id
    )
    session.add(assignment)
    try:
        await session.flush()
    except IntegrityError as error:
        original = getattr(error, "orig", None)
        diagnostic = getattr(original, "diag", None)
        if getattr(diagnostic, "constraint_name", None) == "uq_user_roles_null_scope":
            raise HTTPException(409, "Role assignment already exists") from error
        raise
    return {
        "id": str(assignment.id),
        "user_id": str(user.id),
        "role_id": str(role.id),
        "scope_type": payload.scope_type,
        "scope_id": payload.scope_id,
    }


@router.get("/users/{user_id}/roles", response_model=Page[UserRoleView])
async def list_user_role_assignments(
    user_id: str,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> Page[UserRoleView]:
    await _require_global_owner(actor, session)
    if await session.get(User, user_id) is None:
        raise HTTPException(404, "User not found")
    filters = UserRole.user_id == user_id
    total = await session.scalar(select(func.count()).select_from(UserRole).where(filters))
    rows = await session.execute(
        select(UserRole, Role.name)
        .join(Role, Role.id == UserRole.role_id)
        .where(filters)
        .order_by(UserRole.id)
        .limit(limit)
        .offset(offset)
    )
    items = [
        UserRoleView(
            id=str(assignment.id),
            user_id=str(assignment.user_id),
            role_id=str(assignment.role_id),
            role_name=role_name,
            scope_type=assignment.scope_type,
            scope_id=assignment.scope_id,
        )
        for assignment, role_name in rows
    ]
    return Page(items=items, total=total or 0, limit=limit, offset=offset)


@router.delete("/users/{user_id}/roles/{assignment_id}", status_code=204, response_class=Response)
async def revoke_user_role(
    user_id: str,
    assignment_id: str,
    actor: User = Depends(require_permission("users", "update")),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await _require_owner(actor, session)
    assignment_query = select(UserRole).where(
        UserRole.id == assignment_id, UserRole.user_id == user_id
    )
    assignment = await session.scalar(assignment_query)
    if assignment is None:
        raise HTTPException(404, "Role assignment not found")
    role = await session.get(Role, assignment.role_id)
    if role is not None and role.name == "owner" and assignment.scope_type == "global":
        await _prevent_last_owner_change(session, assignment.user_id)
        # Always acquire the stable role lock before the assignment row lock.
        assignment = await session.scalar(assignment_query.with_for_update())
        if assignment is None:
            raise HTTPException(404, "Role assignment not found")
    else:
        assignment = await session.scalar(assignment_query.with_for_update())
        if assignment is None:
            raise HTTPException(404, "Role assignment not found")
    await session.delete(assignment)
    return Response(status_code=204)


@router.post("/roles/{role_id}/permissions", status_code=201)
async def grant_role_permission(
    role_id: str,
    payload: RolePermissionRequest,
    actor: User = Depends(require_permission("roles", "update")),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await _require_owner(actor, session)
    role = await session.get(Role, role_id)
    permission = await session.get(Permission, payload.permission_id)
    if role is None or permission is None:
        raise HTTPException(404, "Role or permission not found")
    if role.name == "owner":
        raise HTTPException(409, "Owner role permissions are immutable")
    if role.is_system:
        raise HTTPException(409, "System role permissions are immutable")
    if not _permission_assignable(permission.resource, permission.action):
        raise HTTPException(422, "Permission is not assignable")
    if payload.scope_type != "global":
        raise HTTPException(422, "Scoped permission grants are not supported")
    exists = await session.scalar(
        select(RolePermission.id).where(
            RolePermission.role_id == role.id,
            RolePermission.permission_id == permission.id,
            RolePermission.scope_type == payload.scope_type,
        )
    )
    if exists is not None:
        raise HTTPException(409, "Permission grant already exists")
    grant = RolePermission(
        role_id=role.id, permission_id=permission.id, scope_type=payload.scope_type
    )
    session.add(grant)
    await session.flush()
    return {
        "id": str(grant.id),
        "role_id": str(role.id),
        "permission_id": str(permission.id),
        "scope_type": payload.scope_type,
    }


@router.get("/roles/{role_id}/permissions", response_model=Page[RolePermissionView])
async def list_role_permission_grants(
    role_id: str,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> Page[RolePermissionView]:
    await _require_global_owner(actor, session)
    if await session.get(Role, role_id) is None:
        raise HTTPException(404, "Role not found")
    filters = RolePermission.role_id == role_id
    total = await session.scalar(select(func.count()).select_from(RolePermission).where(filters))
    rows = await session.execute(
        select(RolePermission, Permission.resource, Permission.action)
        .join(Permission, Permission.id == RolePermission.permission_id)
        .where(filters)
        .order_by(RolePermission.id)
        .limit(limit)
        .offset(offset)
    )
    items = [
        RolePermissionView(
            id=str(grant.id),
            role_id=str(grant.role_id),
            permission_id=str(grant.permission_id),
            resource=resource,
            action=action,
            scope_type=grant.scope_type,
        )
        for grant, resource, action in rows
    ]
    return Page(items=items, total=total or 0, limit=limit, offset=offset)


@router.delete("/roles/{role_id}/permissions/{grant_id}", status_code=204, response_class=Response)
async def revoke_role_permission(
    role_id: str,
    grant_id: str,
    actor: User = Depends(require_permission("roles", "update")),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await _require_owner(actor, session)
    role = await session.get(Role, role_id)
    if role is None:
        raise HTTPException(404, "Role not found")
    if role.name == "owner":
        raise HTTPException(409, "Owner role permissions are immutable")
    if role.is_system:
        raise HTTPException(409, "System role permissions are immutable")
    grant = await session.scalar(
        select(RolePermission).where(
            RolePermission.id == grant_id, RolePermission.role_id == role.id
        )
    )
    if grant is None:
        raise HTTPException(404, "Permission grant not found")
    await session.delete(grant)
    return Response(status_code=204)
