"""Conservative inventory ledger API; all operations require the global owner."""

from __future__ import annotations

import hashlib
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Location, Party, Role, User, UserRole
from app.db.session import get_session
from app.modules.catalog.models import CatalogVariant
from app.modules.identity.router import current_user
from app.modules.inventory.models import (
    InventoryBalance,
    InventoryMovement,
    InventoryReservation,
    InventoryReservationEvent,
    InventoryReservationOperation,
)
from app.modules.inventory.schemas import (
    AvailabilityView,
    InventoryLocationView,
    InventoryPartyView,
    MovementInput,
    MovementView,
    ReservationInput,
    ReservationListView,
    ReservationReleaseInput,
    ReservationView,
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
    if payload.quantity < 0:
        reserved = (
            await session.scalar(
                select(func.coalesce(func.sum(InventoryReservation.quantity), 0)).where(
                    InventoryReservation.owner_party_id == payload.owner_party_id,
                    InventoryReservation.variant_id == payload.variant_id,
                    InventoryReservation.location_id == payload.location_id,
                    InventoryReservation.status == "active",
                )
            )
        ) or Decimal("0")
        if resulting < reserved:
            raise HTTPException(409, "Movement would consume reserved inventory")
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
    stock_match = (
        InventoryBalance.owner_party_id == owner_party_id,
        InventoryBalance.variant_id == variant_id,
        InventoryBalance.location_id == location_id,
    )
    physical, reserved = (
        await session.execute(
            select(
                func.coalesce(
                    select(InventoryBalance.quantity).where(*stock_match).scalar_subquery(), 0
                ),
                select(func.coalesce(func.sum(InventoryReservation.quantity), 0))
                .where(
                    InventoryReservation.owner_party_id == owner_party_id,
                    InventoryReservation.variant_id == variant_id,
                    InventoryReservation.location_id == location_id,
                    InventoryReservation.status == "active",
                )
                .scalar_subquery(),
            )
        )
    ).one()
    return AvailabilityView(
        owner_party_id=owner_party_id,
        variant_id=variant_id,
        location_id=location_id,
        physical=physical,
        reserved=reserved,
        available=physical - reserved,
    )


async def _lock_stock(session: AsyncSession, owner: UUID, variant: UUID, location: UUID) -> None:
    stock_key = ":".join(map(str, (owner, variant, location)))
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"inventory-stock:{stock_key}"},
    )


def _reservation_view(row: InventoryReservation) -> ReservationView:
    return ReservationView.model_validate(row, from_attributes=True)


@router.post("/reservations", response_model=ReservationView, status_code=201)
async def create_reservation(
    payload: ReservationInput,
    response: Response,
    request: Request,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> ReservationView:
    await _require_global_owner(actor, session)
    if not request.app.state.settings.inventory_reservations_enabled:
        raise HTTPException(503, "Inventory reservations are disabled")
    fingerprint = hashlib.sha256(payload.model_dump_json().encode()).hexdigest()
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"inventory-reservation:reserve:{payload.idempotency_key}"},
    )
    await _lock_stock(session, payload.owner_party_id, payload.variant_id, payload.location_id)
    prior_op = await session.scalar(
        select(InventoryReservationOperation).where(
            InventoryReservationOperation.scope == "reserve",
            InventoryReservationOperation.idempotency_key == payload.idempotency_key,
        )
    )
    if prior_op:
        if prior_op.actor_id != actor.id or prior_op.request_fingerprint != fingerprint:
            raise HTTPException(409, "Idempotency key conflict")
        response.status_code = 200
        return ReservationView.model_validate(prior_op.response_body)
    party = await session.get(Party, payload.owner_party_id)
    if party is None or party.party_type != "natural_person":
        raise HTTPException(422, "Inventory owner must be an existing natural_person party")
    if await session.get(CatalogVariant, payload.variant_id) is None:
        raise HTTPException(404, "Variant not found")
    if await session.get(Location, payload.location_id) is None:
        raise HTTPException(404, "Location not found")
    physical, reserved = (
        await session.execute(
            select(
                func.coalesce(
                    select(InventoryBalance.quantity)
                    .where(
                        InventoryBalance.owner_party_id == payload.owner_party_id,
                        InventoryBalance.variant_id == payload.variant_id,
                        InventoryBalance.location_id == payload.location_id,
                    )
                    .scalar_subquery(),
                    0,
                ),
                select(func.coalesce(func.sum(InventoryReservation.quantity), 0))
                .where(
                    InventoryReservation.owner_party_id == payload.owner_party_id,
                    InventoryReservation.variant_id == payload.variant_id,
                    InventoryReservation.location_id == payload.location_id,
                    InventoryReservation.status == "active",
                )
                .scalar_subquery(),
            )
        )
    ).one()
    if physical - reserved < payload.quantity:
        raise HTTPException(409, "Insufficient available inventory")
    row = InventoryReservation(
        **payload.model_dump(), request_fingerprint=fingerprint, created_by=actor.id
    )
    session.add(row)
    await session.flush()
    view = _reservation_view(row)
    session.add(
        InventoryReservationOperation(
            scope="reserve",
            idempotency_key=payload.idempotency_key,
            actor_id=actor.id,
            request_fingerprint=fingerprint,
            reservation_id=row.id,
            response_body=view.model_dump(mode="json"),
        )
    )
    session.add(
        InventoryReservationEvent(reservation_id=row.id, action="reserved", actor_id=actor.id)
    )
    await session.flush()
    return view


@router.get("/reservations", response_model=list[ReservationListView])
async def list_reservations(
    owner_party_id: UUID,
    variant_id: UUID,
    location_id: UUID,
    status: str | None = Query(default=None, pattern="^(active|released)$"),
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> list[ReservationListView]:
    """List reservations for one stock identity without exposing free-text or keys."""
    await _require_global_owner(actor, session)
    filters = [
        InventoryReservation.owner_party_id == owner_party_id,
        InventoryReservation.variant_id == variant_id,
        InventoryReservation.location_id == location_id,
    ]
    if status is not None:
        filters.append(InventoryReservation.status == status)
    rows = (
        await session.scalars(
            select(InventoryReservation)
            .where(*filters)
            .order_by(InventoryReservation.created_at.desc(), InventoryReservation.id.desc())
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return [ReservationListView.model_validate(row, from_attributes=True) for row in rows]


@router.post("/reservations/{reservation_id}/release", response_model=ReservationView)
async def release_reservation(
    reservation_id: UUID,
    payload: ReservationReleaseInput,
    request: Request,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> ReservationView:
    await _require_global_owner(actor, session)
    if not request.app.state.settings.inventory_reservations_enabled:
        raise HTTPException(503, "Inventory reservations are disabled")
    fingerprint = hashlib.sha256(f"{reservation_id}".encode()).hexdigest()
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
        {"key": f"inventory-reservation:release:{payload.idempotency_key}"},
    )
    prior_op = await session.scalar(
        select(InventoryReservationOperation).where(
            InventoryReservationOperation.scope == "release",
            InventoryReservationOperation.idempotency_key == payload.idempotency_key,
        )
    )
    if prior_op:
        if (
            prior_op.actor_id != actor.id
            or prior_op.request_fingerprint != fingerprint
            or prior_op.reservation_id != reservation_id
        ):
            raise HTTPException(409, "Idempotency key conflict")
        return ReservationView.model_validate(prior_op.response_body)
    # Read key to discover stock identity, then acquire the same lock as physical movements;
    # re-read under lock to avoid acting on stale state.
    row = await session.get(InventoryReservation, reservation_id)
    if row is None:
        raise HTTPException(404, "Reservation not found")
    await _lock_stock(session, row.owner_party_id, row.variant_id, row.location_id)
    row = await session.scalar(
        select(InventoryReservation)
        .where(InventoryReservation.id == reservation_id)
        .with_for_update()
    )
    assert row is not None
    if row.status == "released":
        raise HTTPException(409, "Reservation already released with a different idempotency key")
    row.status = "released"
    row.release_idempotency_key = payload.idempotency_key
    row.released_by = actor.id
    row.released_at = func.now()
    await session.flush()
    await session.refresh(row)
    view = _reservation_view(row)
    session.add(
        InventoryReservationOperation(
            scope="release",
            idempotency_key=payload.idempotency_key,
            actor_id=actor.id,
            request_fingerprint=fingerprint,
            reservation_id=row.id,
            response_body=view.model_dump(mode="json"),
        )
    )
    session.add(
        InventoryReservationEvent(reservation_id=row.id, action="released", actor_id=actor.id)
    )
    await session.flush()
    return view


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
