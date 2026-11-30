"""Create and read draft orders; no confirmation, pricing, payment, or stock behavior."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Company, IdempotencyKey, Role, User, UserRole
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.identity.router import current_user
from app.modules.orders.models import Order, OrderItem

router = APIRouter(prefix="/orders", tags=["orders"])


async def require_global_owner(
    user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> User:
    assignment = await session.scalar(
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
    if assignment is None:
        raise HTTPException(403, "Global owner access required")
    return user


class OrderItemInput(BaseModel):
    variant_id: UUID
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)


class OrderCreate(BaseModel):
    company_id: UUID
    channel: str = Field(pattern=r"^(pos|perfectwork_web|supercupos_web)$")
    items: list[OrderItemInput] = Field(min_length=1, max_length=100)


class OrderItemView(BaseModel):
    id: UUID
    variant_id: UUID
    quantity: Decimal


class OrderView(BaseModel):
    id: UUID
    company_id: UUID
    channel: str
    status: str
    created_by: UUID
    created_at: datetime
    items: list[OrderItemView]


async def _view(session: AsyncSession, order: Order) -> OrderView:
    items = (
        await session.scalars(
            select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.id)
        )
    ).all()
    return OrderView(
        id=order.id,
        company_id=order.company_id,
        channel=order.channel,
        status=order.status,
        created_by=order.created_by,
        created_at=order.created_at,
        items=[
            OrderItemView(id=item.id, variant_id=item.variant_id, quantity=item.quantity)
            for item in items
        ],
    )


@router.post("", response_model=OrderView, status_code=201)
async def create_order(
    payload: OrderCreate,
    idempotency_key: str = Header(
        ...,
        alias="Idempotency-Key",
        min_length=1,
        max_length=255,
        pattern=r"^[\x21-\x7e]+$",
    ),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> OrderView:
    if await session.get(Company, payload.company_id) is None:
        raise HTTPException(422, "Company does not exist")
    for line in payload.items:
        variant = await session.get(CatalogVariant, line.variant_id)
        if variant is None or not variant.is_active or variant.deleted_at is not None:
            raise HTTPException(422, "Each variant must be active and not deleted")
        product = await session.get(CatalogProduct, variant.product_id)
        if product is None or not product.is_active or product.deleted_at is not None:
            raise HTTPException(422, "Each variant must belong to an active product")
        publication = await session.scalar(
            select(ChannelProduct.id).where(
                ChannelProduct.variant_id == line.variant_id,
                ChannelProduct.company_id == payload.company_id,
                ChannelProduct.channel == payload.channel,
                ChannelProduct.is_published.is_(True),
            )
        )
        if publication is None:
            raise HTTPException(422, "Each variant must be published for this company and channel")

    canonical_request = json.dumps(
        {"actor_id": str(actor.id), "payload": payload.model_dump(mode="json")},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    fingerprint = hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    scope = "orders:create"
    await session.execute(
        insert(IdempotencyKey)
        .values(
            scope=scope,
            idempotency_key=idempotency_key,
            request_fingerprint=fingerprint,
        )
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    stored_key = await session.scalar(
        select(IdempotencyKey)
        .where(
            IdempotencyKey.scope == scope,
            IdempotencyKey.idempotency_key == idempotency_key,
        )
        .with_for_update()
    )
    if stored_key is None:
        raise HTTPException(500, "Unable to reserve idempotency key")
    if stored_key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key was already used for a different request")
    if stored_key.response_body is not None:
        await session.commit()
        return OrderView.model_validate(stored_key.response_body)

    order = Order(
        company_id=payload.company_id,
        channel=payload.channel,
        status="draft",
        created_by=actor.id,
    )
    session.add(order)
    await session.flush()
    session.add_all(
        [
            OrderItem(order_id=order.id, variant_id=line.variant_id, quantity=line.quantity)
            for line in payload.items
        ]
    )
    await session.flush()
    await record_operation(
        session,
        action="order.draft_created",
        actor_id=actor.id,
        resource_type="order",
        resource_id=order.id,
        company_id=order.company_id,
    )
    response = await _view(session, order)
    stored_key.response_status = 201
    stored_key.response_body = response.model_dump(mode="json")
    stored_key.completed_at = datetime.now(UTC)
    await session.commit()
    return response


@router.get("", response_model=list[OrderView])
async def list_orders(
    company_id: UUID,
    status: Literal["draft"] = "draft",
    created_from: datetime | None = None,
    created_to: datetime | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> list[OrderView]:
    if await session.get(Company, company_id) is None:
        raise HTTPException(404, "Company not found")
    for value in (created_from, created_to):
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise HTTPException(422, "Date filters must include a timezone")
    if created_from is not None and created_to is not None and created_from > created_to:
        raise HTTPException(422, "created_from must be earlier than or equal to created_to")

    query = select(Order).where(Order.company_id == company_id, Order.status == status)
    if created_from is not None:
        query = query.where(Order.created_at >= created_from)
    if created_to is not None:
        query = query.where(Order.created_at <= created_to)
    orders = (
        await session.scalars(
            query.order_by(Order.created_at.desc(), Order.id).offset(offset).limit(limit)
        )
    ).all()
    return [await _view(session, order) for order in orders]


@router.get("/{order_id}", response_model=OrderView)
async def get_order(
    order_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> OrderView:
    order = await session.get(Order, order_id)
    if order is None:
        raise HTTPException(404, "Order not found")
    return await _view(session, order)
