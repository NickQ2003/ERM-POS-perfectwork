"""POS draft-order endpoints scoped to the authenticated site."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import cast
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import IdempotencyKey, PosAssignment, PosSession, PosSite
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.orders.models import Order, OrderItem
from app.modules.orders.router import OrderItemInput, OrderView, _view
from app.modules.pos.router import current_pos

router = APIRouter(prefix="/pos/orders", tags=["pos orders"])
ALLOWED_PROFILES = {"cajero", "supervisor"}


class PosOrderCreate(BaseModel):
    model_config = {"extra": "forbid"}

    items: list[OrderItemInput] = Field(min_length=1, max_length=100)

    @field_validator("items", mode="before")
    @classmethod
    def require_decimal_string_quantities(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        for item in value:
            if isinstance(item, dict) and not isinstance(item.get("quantity"), str):
                raise ValueError("quantity must be a decimal string")
        return value


async def _authorized_site(
    auth: tuple[PosSession, PosSite, PosAssignment],
) -> tuple[PosSession, PosSite]:
    pos_session, site, assignment = auth
    if assignment.profile not in ALLOWED_PROFILES:
        raise HTTPException(403, "POS order access denied")
    return pos_session, site


def _require_pos_orders_enabled(request: Request) -> None:
    if not getattr(request.app.state.settings, "pos_orders_enabled", False):
        raise HTTPException(503, "POS draft orders are disabled")


@router.post("", response_model=OrderView, status_code=201)
async def create_pos_draft(
    payload: PosOrderCreate,
    request: Request,
    idempotency_key: str = Header(
        ...,
        alias="Idempotency-Key",
        min_length=1,
        max_length=255,
        pattern=r"^[\x21-\x7e]+$",
    ),
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> OrderView:
    pos_session, site = await _authorized_site(auth)
    _require_pos_orders_enabled(request)
    canonical = json.dumps(
        {
            "actor_id": str(pos_session.user_id),
            "site_id": str(site.id),
            "payload": payload.model_dump(mode="json"),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    scope = f"pos:orders:create:{site.id}"
    await session.execute(
        insert(IdempotencyKey)
        .values(scope=scope, idempotency_key=idempotency_key, request_fingerprint=fingerprint)
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    key = await session.scalar(
        select(IdempotencyKey)
        .where(IdempotencyKey.scope == scope, IdempotencyKey.idempotency_key == idempotency_key)
        .with_for_update()
    )
    if key is None:
        raise HTTPException(500, "Unable to reserve idempotency key")
    if key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key was already used for a different request")
    if key.response_body is not None:
        return OrderView.model_validate(key.response_body)

    variant_ids = [line.variant_id for line in payload.items]
    if len(set(variant_ids)) != len(variant_ids):
        raise HTTPException(422, "Each variant may appear only once")
    published = (
        await session.scalars(
            select(CatalogVariant.id)
            .join(CatalogProduct, CatalogProduct.id == CatalogVariant.product_id)
            .join(ChannelProduct, ChannelProduct.variant_id == CatalogVariant.id)
            .where(
                CatalogVariant.id.in_(variant_ids),
                CatalogVariant.is_active.is_(True),
                CatalogVariant.deleted_at.is_(None),
                CatalogProduct.is_active.is_(True),
                CatalogProduct.deleted_at.is_(None),
                ChannelProduct.company_id == site.company_id,
                ChannelProduct.channel == "pos",
                ChannelProduct.is_published.is_(True),
            )
        )
    ).all()
    if set(published) != set(variant_ids):
        raise HTTPException(422, "Each variant must be active and published for this POS site")

    order = Order(
        company_id=site.company_id,
        site_id=site.id,
        channel="pos",
        status="draft",
        created_by=pos_session.user_id,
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
        action="pos.order.draft_created",
        actor_id=cast(UUID, pos_session.user_id),
        resource_type="order",
        resource_id=order.id,
        company_id=cast(UUID, site.company_id),
    )
    response = await _view(session, order)
    key.response_status = 201
    key.response_body = response.model_dump(mode="json")
    key.completed_at = datetime.now(UTC)
    return response


@router.get("", response_model=list[OrderView])
async def list_pos_drafts(
    request: Request,
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> list[OrderView]:
    _, site = await _authorized_site(auth)
    _require_pos_orders_enabled(request)
    orders = (
        await session.scalars(
            select(Order)
            .where(Order.site_id == site.id, Order.status == "draft")
            .order_by(Order.created_at.desc(), Order.id)
            .offset(offset)
            .limit(limit)
        )
    ).all()
    return [await _view(session, order) for order in orders]


@router.get("/{order_id}", response_model=OrderView)
async def get_pos_draft(
    order_id: UUID,
    request: Request,
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> OrderView:
    _, site = await _authorized_site(auth)
    _require_pos_orders_enabled(request)
    order = await session.scalar(
        select(Order).where(
            Order.id == order_id,
            Order.site_id == site.id,
            Order.status == "draft",
        )
    )
    if order is None:
        raise HTTPException(404, "Draft order not found")
    return await _view(session, order)
