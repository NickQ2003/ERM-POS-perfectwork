"""Consume existing reservations through the shared physical stock ledger."""

from __future__ import annotations

import hashlib
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.inventory.models import (
    InventoryBalance,
    InventoryMovement,
    InventoryReservation,
    InventoryReservationEvent,
)
from app.modules.inventory.router import _lock_stock


async def consume_reservations(
    session: AsyncSession, reservation_ids: list[UUID], *, actor_id: UUID, reason: str
) -> None:
    rows = (
        await session.scalars(
            select(InventoryReservation).where(InventoryReservation.id.in_(reservation_ids))
        )
    ).all()
    if len(rows) != len(reservation_ids):
        raise HTTPException(409, "Reservations are incomplete")
    stocks = {(row.owner_party_id, row.variant_id, row.location_id) for row in rows}
    for owner, variant, location in sorted(stocks, key=lambda stock: tuple(map(str, stock))):
        await _lock_stock(session, owner, variant, location)

    locked = (
        await session.scalars(
            select(InventoryReservation)
            .where(InventoryReservation.id.in_(reservation_ids))
            .order_by(InventoryReservation.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    ).all()
    if len(locked) != len(reservation_ids) or any(row.status != "active" for row in locked):
        raise HTTPException(409, "A required reservation is no longer active")
    for row in locked:
        balance = await session.scalar(
            select(InventoryBalance)
            .where(
                InventoryBalance.owner_party_id == row.owner_party_id,
                InventoryBalance.variant_id == row.variant_id,
                InventoryBalance.location_id == row.location_id,
            )
            .with_for_update()
        )
        if balance is None or balance.quantity < row.quantity:
            raise HTTPException(409, "Physical stock cannot fulfill the reservation")
        balance.quantity -= row.quantity
        row.status = "consumed"
        session.add(
            InventoryMovement(
                owner_party_id=row.owner_party_id,
                variant_id=row.variant_id,
                location_id=row.location_id,
                movement_type="issue",
                quantity=-row.quantity,
                balance_after=balance.quantity,
                reason=reason,
                idempotency_key=f"reservation-consumption:{uuid4()}",
                request_fingerprint=hashlib.sha256(str(row.id).encode()).hexdigest(),
                created_by=actor_id,
            )
        )
        session.add(
            InventoryReservationEvent(reservation_id=row.id, action="consumed", actor_id=actor_id)
        )
        await session.flush()
