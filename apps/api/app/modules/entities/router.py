"""Owner-only registration of companies, natural persons and locations."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    Company,
    EntityCreationAudit,
    Location,
    Party,
    Role,
    User,
    UserRole,
)
from app.db.session import get_session
from app.modules.identity.router import current_user

router = APIRouter(tags=["entities"])


class EntityInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CompanyCreate(EntityInput):
    name: str = Field(min_length=1, max_length=200)


class PersonCreate(EntityInput):
    display_name: str = Field(min_length=1, max_length=200)


class LocationCreate(EntityInput):
    name: str = Field(min_length=1, max_length=200)
    company_id: UUID | None = None


async def _require_global_system_owner(actor: User, session: AsyncSession) -> None:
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
        raise HTTPException(403, "Global system owner access required")


async def _audit(session: AsyncSession, entity_type: str, entity_id: UUID, actor: User) -> None:
    session.add(
        EntityCreationAudit(
            entity_type=entity_type,
            entity_id=str(entity_id),
            actor_id=actor.id,
            occurred_at=datetime.now(UTC),
        )
    )


@router.get("/entities/audit")
async def list_entity_creation_audit(
    entity_type: str | None = Query(default=None, max_length=30),
    entity_id: str | None = Query(default=None, max_length=36),
    actor_id: UUID | None = None,
    occurred_after: datetime | None = None,
    occurred_before: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    """List the minimal, append-only entity-creation audit for global system owners."""
    await _require_global_system_owner(actor, session)
    if (
        occurred_after is not None
        and occurred_before is not None
        and occurred_after > occurred_before
    ):
        raise HTTPException(422, "occurred_after must not be later than occurred_before")

    filters = []
    if entity_type is not None:
        filters.append(EntityCreationAudit.entity_type == entity_type)
    if entity_id is not None:
        filters.append(EntityCreationAudit.entity_id == entity_id)
    if actor_id is not None:
        filters.append(EntityCreationAudit.actor_id == actor_id)
    if occurred_after is not None:
        filters.append(EntityCreationAudit.occurred_at >= occurred_after)
    if occurred_before is not None:
        filters.append(EntityCreationAudit.occurred_at <= occurred_before)

    total = await session.scalar(
        select(func.count()).select_from(EntityCreationAudit).where(*filters)
    )
    rows = (
        await session.scalars(
            select(EntityCreationAudit)
            .where(*filters)
            .order_by(EntityCreationAudit.occurred_at.desc(), EntityCreationAudit.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return {
        "items": [
            {
                "id": str(row.id),
                "entity_type": row.entity_type,
                "entity_id": row.entity_id,
                "actor_id": str(row.actor_id),
                "occurred_at": row.occurred_at,
            }
            for row in rows
        ],
        "total": total or 0,
        "limit": limit,
        "offset": offset,
    }


async def _reject_duplicate(
    session: AsyncSession,
    model: type[Company] | type[Location],
    name: str,
    company_id: UUID | None = None,
) -> None:
    # Match PostgreSQL's lower(name) index expression; casefold() has broader
    # Unicode mappings and could disagree with the database constraint.
    query = select(model.id).where(func.lower(model.name) == name.lower())
    if model is Location:
        query = query.where(Location.company_id == company_id)
    if await session.scalar(query.limit(1)) is not None:
        raise HTTPException(409, "An entity with this name already exists in this scope")


@router.post("/companies", status_code=201)
async def create_company(
    payload: CompanyCreate,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await _require_global_system_owner(actor, session)
    name = payload.name.strip()
    await _reject_duplicate(session, Company, name)
    try:
        async with session.begin_nested():
            party = Party(party_type="legal_entity", display_name=name)
            session.add(party)
            await session.flush()
            company = Company(party_id=party.id, name=name)
            session.add(company)
            await session.flush()
            await _audit(session, "company", company.id, actor)
            await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "An entity with this name already exists in this scope") from error
    return {"id": str(company.id), "party_id": str(party.id), "name": company.name}


@router.post("/owners", status_code=201)
async def create_owner_person(
    payload: PersonCreate,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await _require_global_system_owner(actor, session)
    # The inventory-owner trigger expects this exact value.
    try:
        async with session.begin_nested():
            party = Party(party_type="natural_person", display_name=payload.display_name)
            session.add(party)
            await session.flush()
            await _audit(session, "natural_person", party.id, actor)
            await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "Entity could not be created") from error
    return {"id": str(party.id), "display_name": party.display_name}


@router.post("/locations", status_code=201)
async def create_location(
    payload: LocationCreate,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str | None]:
    await _require_global_system_owner(actor, session)
    if payload.company_id is not None and await session.get(Company, payload.company_id) is None:
        raise HTTPException(422, "Company does not exist")
    name = payload.name.strip()
    await _reject_duplicate(session, Location, name, payload.company_id)
    try:
        async with session.begin_nested():
            location = Location(company_id=payload.company_id, name=name)
            session.add(location)
            await session.flush()
            await _audit(session, "location", location.id, actor)
            await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "An entity with this name already exists in this scope") from error
    return {
        "id": str(location.id),
        "name": location.name,
        "company_id": str(location.company_id) if location.company_id else None,
    }
