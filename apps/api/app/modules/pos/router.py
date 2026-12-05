"""POS site discovery and authentication; deliberately separate from console sessions."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID

import anyio
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Company, PosAssignment, PosSession, PosSite, User
from app.db.session import get_session
from app.modules.identity.rate_limit import enforce_login_rate_limit
from app.modules.identity.router import _require_global_owner, current_user
from app.modules.identity.security import (
    DUMMY_PASSWORD_HASH,
    new_session_token,
    normalize_email,
    token_digest,
    verify_password,
)

router = APIRouter(prefix="/pos", tags=["pos-auth"])
bearer = HTTPBearer(auto_error=False)


class LoginRequest(BaseModel):
    site_id: UUID
    email: str = Field(min_length=3, max_length=320)
    password: str = Field(min_length=1, max_length=1024)


class SiteCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    company_id: UUID
    name: str = Field(min_length=1, max_length=200)


class AssignmentCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    user_id: UUID
    profile: str = Field(min_length=1, max_length=100)


@router.get("/sites")
async def list_sites(session: AsyncSession = Depends(get_session)) -> list[dict[str, str]]:
    sites = (
        await session.scalars(
            select(PosSite).where(PosSite.is_active.is_(True)).order_by(PosSite.name, PosSite.id)
        )
    ).all()
    return [{"id": str(site.id), "name": site.name} for site in sites]


@router.get("/admin/sites")
async def list_admin_sites(
    actor: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> list[dict[str, object]]:
    """Owner administration list; unlike public discovery this includes inactive sites."""
    await _require_global_owner(actor, session)
    rows = await session.execute(
        select(PosSite, Company)
        .join(Company, Company.id == PosSite.company_id)
        .order_by(Company.name, PosSite.name, PosSite.id)
    )
    return [
        {
            "id": str(site.id),
            "name": site.name,
            "is_active": site.is_active,
            "company": {"id": str(company.id), "name": company.name},
        }
        for site, company in rows
    ]


@router.get("/sites/{site_id}/assignments")
async def list_site_assignments(
    site_id: UUID, actor: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> list[dict[str, object]]:
    await _require_global_owner(actor, session)
    if await session.get(PosSite, site_id) is None:
        raise HTTPException(404, "POS site not found")
    rows = await session.execute(
        select(PosAssignment, User)
        .join(User, User.id == PosAssignment.user_id)
        .where(PosAssignment.site_id == site_id)
        .order_by(User.email, PosAssignment.id)
    )
    return [
        {
            "id": str(assignment.id),
            "user_id": str(user.id),
            "email": user.email,
            "site_id": str(assignment.site_id),
            "profile": assignment.profile,
            "is_active": assignment.is_active,
        }
        for assignment, user in rows
    ]


@router.post("/auth/login")
async def login(
    payload: LoginRequest, request: Request, session: AsyncSession = Depends(get_session)
) -> dict[str, object]:
    email = normalize_email(payload.email)
    await enforce_login_rate_limit(session, request, email, request.app.state.settings)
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
    row = await session.execute(
        select(PosAssignment, PosSite)
        .join(PosSite, PosSite.id == PosAssignment.site_id)
        .where(
            PosAssignment.user_id == user.id,
            PosAssignment.site_id == payload.site_id,
            PosAssignment.is_active.is_(True),
            PosSite.is_active.is_(True),
        )
        .with_for_update(of=PosAssignment)
    )
    assigned = row.one_or_none()
    if assigned is None:
        raise HTTPException(
            401, "Invalid email or password", headers={"WWW-Authenticate": "Bearer"}
        )
    assignment, site = assigned
    token = new_session_token()
    expires = datetime.now(UTC) + timedelta(hours=12)
    session.add(
        PosSession(
            token_hash=token_digest(token), user_id=user.id, site_id=site.id, expires_at=expires
        )
    )
    return {
        "access_token": token,
        "expires_at": expires,
        "site": {"id": str(site.id), "name": site.name},
        "profile": assignment.profile,
    }


async def current_pos(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    session: AsyncSession = Depends(get_session),
) -> tuple[PosSession, PosSite, PosAssignment]:
    if credentials is None:
        raise HTTPException(401, "Authentication required", headers={"WWW-Authenticate": "Bearer"})
    result = await session.execute(
        select(PosSession, PosSite, PosAssignment)
        .join(PosSite, PosSite.id == PosSession.site_id)
        .join(
            PosAssignment,
            (PosAssignment.user_id == PosSession.user_id)
            & (PosAssignment.site_id == PosSession.site_id),
        )
        .join(User, User.id == PosSession.user_id)
        .where(
            PosSession.token_hash == token_digest(credentials.credentials),
            PosSession.revoked_at.is_(None),
            PosSession.expires_at > datetime.now(UTC),
            PosSite.is_active.is_(True),
            PosAssignment.is_active.is_(True),
            User.is_active.is_(True),
        )
    )
    found = result.one_or_none()
    if found is None:
        raise HTTPException(
            401, "Invalid or expired session", headers={"WWW-Authenticate": "Bearer"}
        )
    return found[0], found[1], found[2]


@router.get("/auth/me")
async def me(
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
) -> dict[str, object]:
    _, site, assignment = auth
    return {"site": {"id": str(site.id), "name": site.name}, "profile": assignment.profile}


@router.post("/auth/logout", status_code=204, response_class=Response)
async def logout(
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
) -> Response:
    auth[0].revoked_at = datetime.now(UTC)
    return Response(status_code=204)


@router.post("/sites", status_code=201)
async def create_site(
    payload: SiteCreate,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await _require_global_owner(actor, session)
    if await session.get(Company, payload.company_id) is None:
        raise HTTPException(404, "Company not found")
    site = PosSite(company_id=payload.company_id, name=payload.name.strip(), is_active=True)
    session.add(site)
    await session.flush()
    return {"id": str(site.id), "name": site.name}


@router.delete("/sites/{site_id}", status_code=204, response_class=Response)
async def deactivate_site(
    site_id: UUID, actor: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> Response:
    await _require_global_owner(actor, session)
    site = await session.scalar(select(PosSite).where(PosSite.id == site_id).with_for_update())
    if site is None:
        raise HTTPException(404, "POS site not found")
    site.is_active = False
    await session.execute(
        update(PosSession)
        .where(PosSession.site_id == site.id, PosSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(UTC))
    )
    return Response(status_code=204)


@router.post("/sites/{site_id}/assignments", status_code=201)
async def assign_user(
    site_id: UUID,
    payload: AssignmentCreate,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await _require_global_owner(actor, session)
    site = await session.scalar(select(PosSite).where(PosSite.id == site_id).with_for_update())
    user = await session.get(User, payload.user_id)
    if site is None or user is None:
        raise HTTPException(404, "Site or user not found")
    if not site.is_active or not user.is_active:
        raise HTTPException(409, "Site and user must be active")
    assignment = await session.scalar(
        select(PosAssignment)
        .where(PosAssignment.user_id == user.id, PosAssignment.site_id == site.id)
        .with_for_update()
    )
    if assignment is not None:
        if assignment.is_active:
            raise HTTPException(409, "User is already assigned to this POS site")
        assignment.profile = payload.profile.strip()
        assignment.is_active = True
        await session.execute(
            update(PosSession)
            .where(
                PosSession.user_id == user.id,
                PosSession.site_id == site.id,
                PosSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        await session.flush()
        return {
            "id": str(assignment.id),
            "user_id": str(user.id),
            "site_id": str(site.id),
            "profile": assignment.profile,
        }
    assignment = PosAssignment(
        user_id=user.id, site_id=site.id, profile=payload.profile.strip(), is_active=True
    )
    session.add(assignment)
    await session.flush()
    return {
        "id": str(assignment.id),
        "user_id": str(user.id),
        "site_id": str(site.id),
        "profile": assignment.profile,
    }


@router.delete(
    "/sites/{site_id}/assignments/{assignment_id}", status_code=204, response_class=Response
)
async def revoke_assignment(
    site_id: UUID,
    assignment_id: UUID,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await _require_global_owner(actor, session)
    assignment = await session.scalar(
        select(PosAssignment)
        .where(PosAssignment.id == assignment_id, PosAssignment.site_id == site_id)
        .with_for_update()
    )
    if assignment is None:
        raise HTTPException(404, "POS assignment not found")
    assignment.is_active = False
    await session.execute(
        update(PosSession)
        .where(
            PosSession.user_id == assignment.user_id,
            PosSession.site_id == assignment.site_id,
            PosSession.revoked_at.is_(None),
        )
        .values(revoked_at=datetime.now(UTC))
    )
    return Response(status_code=204)
