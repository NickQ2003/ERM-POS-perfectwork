"""Confirmed stock orders, internal cash payments and delivery."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import IdempotencyKey
from app.modules.audit import record_operation
from app.modules.cash.pos_models import PosCashSession
from app.modules.inventory.consumption import consume_reservations
from app.modules.orders.models import Order, OrderItem, OrderPayment


class PaymentInput(BaseModel):
    model_config = {"extra": "forbid"}
    amount: Decimal = Field(gt=0, max_digits=18, decimal_places=2)


class PaymentReceipt(BaseModel):
    id: UUID
    amount: Decimal
    created_at: datetime


class StockSaleView(BaseModel):
    id: UUID
    total: Decimal
    paid: Decimal
    balance: Decimal
    delivered_at: datetime | None
    payments: list[PaymentReceipt]


async def stock_sale_view(session: AsyncSession, order: Order) -> tuple[StockSaleView, list[UUID]]:
    lines = (
        await session.execute(
            select(OrderItem.total_snapshot, OrderItem.stock_reservation_id).where(
                OrderItem.order_id == order.id
            )
        )
    ).all()
    reservation_ids = [reservation for _, reservation in lines if reservation is not None]
    totals = [total for total, _ in lines if total is not None]
    if not lines or len(reservation_ids) != len(lines) or len(totals) != len(lines):
        raise HTTPException(409, "Order does not have a complete stock confirmation")
    payments = (
        await session.scalars(
            select(OrderPayment)
            .where(OrderPayment.order_id == order.id)
            .order_by(OrderPayment.created_at, OrderPayment.id)
        )
    ).all()
    total = sum(totals, Decimal("0.00"))
    paid = sum((payment.amount for payment in payments), Decimal("0.00"))
    return StockSaleView(
        id=order.id,
        total=total,
        paid=paid,
        balance=total - paid,
        delivered_at=order.delivered_at,
        payments=[
            PaymentReceipt(id=payment.id, amount=payment.amount, created_at=payment.created_at)
            for payment in payments
        ],
    ), reservation_ids


async def settle_stock_sale(
    session: AsyncSession,
    order: Order,
    actor_id: UUID,
    idempotency_key: str,
    payment: PaymentInput | None = None,
) -> StockSaleView:
    """The caller holds the order row lock for the enclosing transaction."""
    operation = "payment" if payment else "delivery"
    scope = f"orders:stock-sale:{operation}:{order.id}"
    amount = payment.amount.quantize(Decimal("0.01")) if payment else None
    fingerprint = hashlib.sha256(f"{actor_id}:{amount}".encode()).hexdigest()
    await session.execute(
        insert(IdempotencyKey)
        .values(scope=scope, idempotency_key=idempotency_key, request_fingerprint=fingerprint)
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    key = await session.scalar(
        select(IdempotencyKey).where(
            IdempotencyKey.scope == scope, IdempotencyKey.idempotency_key == idempotency_key
        )
    )
    if key is None or key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key conflict")
    if key.response_body is not None:
        return StockSaleView.model_validate(key.response_body)
    state, reservations = await stock_sale_view(session, order)
    if state.delivered_at is not None:
        raise HTTPException(409, "Order has already been delivered")
    if amount is not None:
        if amount > state.balance:
            raise HTTPException(409, "Payment exceeds the outstanding balance")
        cash_id = await session.scalar(
            select(PosCashSession.id)
            .where(PosCashSession.site_id == order.site_id, PosCashSession.status == "open")
            .with_for_update()
        )
        if cash_id is None:
            raise HTTPException(409, "An open POS cash session is required")
        session.add(
            OrderPayment(
                order_id=order.id, amount=amount, cash_session_id=cash_id, created_by=actor_id
            )
        )
    else:
        if state.balance != 0:
            raise HTTPException(409, "The demo requires full payment before delivery")
        await consume_reservations(
            session, reservations, actor_id=actor_id, reason=f"Stock order delivery {order.id}"
        )
        order.delivered_at = datetime.now(UTC)
    await session.flush()
    await record_operation(
        session,
        action=f"pos.stock_sale.{operation}",
        actor_id=actor_id,
        resource_type="order",
        resource_id=order.id,
        company_id=order.company_id,
    )
    view, _ = await stock_sale_view(session, order)
    key.response_status = 201 if payment else 200
    key.response_body = view.model_dump(mode="json")
    key.completed_at = datetime.now(UTC)
    return view
