"""Conservative inventory ledger API; all operations require the global owner."""

from __future__ import annotations

import hashlib
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Location, Party, Role, User, UserRole
from app.db.session import get_session
from app.modules.catalog.models import CatalogVariant
from app.modules.identity.router import current_user
from app.modules.inventory.models import InventoryBalance, InventoryMovement
from app.modules.inventory.schemas import (
    AvailabilityView,
    InventoryLocationView,
    InventoryPartyView,
    MovementInput,
    MovementView,
)

router = APIRouter(prefix="/inventory", tags=["inventory"])


async def _require_global_owner(actor: User, session: AsyncSession) -> None:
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
        raise HTTPException(403, "Global owner access required")


def _view(movement: InventoryMovement) -> MovementView:
    return MovementView(
        id=movement.id,
        owner_party_id=movement.owner_party_id,
        variant_id=movement.variant_id,
        location_id=movement.location_id,
        movement_type=movement.movement_type,
        quantity=movement.quantity,
        balance_after=movement.balance_after,
        reason=movement.reason,
        idempotency_key=movement.idempotency_key,
        created_at=movement.created_at,
    )


@router.post("/movements", response_model=MovementView, status_code=201)
async def create_movement(
    payload: MovementInput,
    response: Response,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> MovementView:
    await _require_global_owner(actor, session)
    fingerprint = hashlib.sha256(payload.model_dump_json().encode()).hexdigest()
    # Serialize first-use as well as updates of the same stock key. Hash collisions
    # only cause extra serialization, never cross-key data corruption.
    stock_key = ":".join(
        map(str, (payload.owner_party_id, payload.variant_id, payload.location_id))
    )
    for lock_key in (
        f"inventory-idempotency:{payload.idempotency_key}",
        f"inventory-stock:{stock_key}",
    ):
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": lock_key}
        )
    prior = await session.scalar(
        select(InventoryMovement).where(
            InventoryMovement.idempotency_key == payload.idempotency_key
        )
    )
    if prior is not None:
        if prior.created_by != actor.id:
            raise HTTPException(409, "Idempotency key belongs to a different actor")
        if prior.request_fingerprint != fingerprint:
            raise HTTPException(409, "Idempotency key was already used for a different request")
        response.status_code = 200
        return _view(prior)

    party = await session.get(Party, payload.owner_party_id)
    if party is None or party.party_type != "natural_person":
        raise HTTPException(422, "Inventory owner must be an existing natural_person party")
    if await session.get(CatalogVariant, payload.variant_id) is None:
        raise HTTPException(404, "Variant not found")
    if await session.get(Location, payload.location_id) is None:
        raise HTTPException(404, "Location not found")

    balance = await session.scalar(
        select(InventoryBalance)
        .where(
            InventoryBalance.owner_party_id == payload.owner_party_id,
            InventoryBalance.variant_id == payload.variant_id,
            InventoryBalance.location_id == payload.location_id,
        )
        .with_for_update()
    )
    current = balance.quantity if balance is not None else Decimal("0")
    resulting = current + payload.quantity
    if resulting < 0:
        raise HTTPException(409, "Movement would make physical stock negative")
    if balance is None:
        balance = InventoryBalance(
            owner_party_id=payload.owner_party_id,
            variant_id=payload.variant_id,
            location_id=payload.location_id,
            quantity=resulting,
        )
        session.add(balance)
    else:
        balance.quantity = resulting
    movement = InventoryMovement(
        owner_party_id=payload.owner_party_id,
        variant_id=payload.variant_id,
        location_id=payload.location_id,
        movement_type=payload.movement_type,
        quantity=payload.quantity,
        balance_after=resulting,
        reason=payload.reason,
        idempotency_key=payload.idempotency_key,
        request_fingerprint=fingerprint,
        created_by=actor.id,
    )
    session.add(movement)
    await session.flush()
    return _view(movement)


@router.get("/availability", response_model=AvailabilityView)
async def availability(
    owner_party_id: UUID,
    variant_id: UUID,
    location_id: UUID,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> AvailabilityView:
    await _require_global_owner(actor, session)
    balance = await session.scalar(
        select(InventoryBalance).where(
            InventoryBalance.owner_party_id == owner_party_id,
            InventoryBalance.variant_id == variant_id,
            InventoryBalance.location_id == location_id,
        )
    )
    physical = balance.quantity if balance is not None else Decimal("0")
    return AvailabilityView(
        owner_party_id=owner_party_id,
        variant_id=variant_id,
        location_id=location_id,
        physical=physical,
        reserved=None,
        available=None,
    )


@router.get("/owners", response_model=list[InventoryPartyView])
async def list_natural_person_owners(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> list[InventoryPartyView]:
    """List natural-person inventory owners for the globally scoped inventory UI."""
    await _require_global_owner(actor, session)
    parties = (
        await session.scalars(
            select(Party)
            .where(Party.party_type == "natural_person")
            .order_by(Party.display_name, Party.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return [InventoryPartyView(id=party.id, display_name=party.display_name) for party in parties]


@router.get("/locations", response_model=list[InventoryLocationView])
async def list_inventory_locations(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> list[InventoryLocationView]:
    """List all inventory locations; company ownership is deliberately not inferred."""
    await _require_global_owner(actor, session)
    locations = (
        await session.scalars(
            select(Location).order_by(Location.name, Location.id).offset(offset).limit(limit)
        )
    ).all()
    return [InventoryLocationView(id=location.id, name=location.name) for location in locations]


@router.get("/kardex", response_model=list[MovementView])
async def kardex(
    owner_party_id: UUID,
    variant_id: UUID,
    location_id: UUID,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> list[MovementView]:
    await _require_global_owner(actor, session)
    rows = (
        await session.scalars(
            select(InventoryMovement)
            .where(
                InventoryMovement.owner_party_id == owner_party_id,
                InventoryMovement.variant_id == variant_id,
                InventoryMovement.location_id == location_id,
            )
            # UUID is a deterministic tie-breaker only; equal timestamps do not encode
            # a causal order between movements.
            .order_by(InventoryMovement.created_at.desc(), InventoryMovement.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return [_view(row) for row in rows]
