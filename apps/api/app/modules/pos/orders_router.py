"""POS order endpoints scoped to the authenticated site."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import IdempotencyKey, PosAssignment, PosSession, PosSite
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.catalog.prices import current_cop_price_by_variant
from app.modules.orders.models import Order, OrderItem
from app.modules.orders.router import (
    ConfirmedOrderView,
    OrderItemInput,
    OrderView,
    PosStockConfirmation,
    StockQuote,
    StockQuoteItem,
    _exact_cop_total,
    _view,
    confirm_stock_order,
)
from app.modules.orders.stock_sale import (
    PaymentInput,
    StockSaleView,
    settle_stock_sale,
    stock_sale_view,
)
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


class PosOrderItemsReplace(PosOrderCreate):
    """Complete replacement of a draft's item set."""

    expected_items: list[OrderItemInput] = Field(min_length=1, max_length=100)

    @field_validator("expected_items", mode="before")
    @classmethod
    def require_decimal_string_expected_quantities(cls, value: object) -> object:
        if not isinstance(value, list):
            return value
        for item in value:
            if isinstance(item, dict) and not isinstance(item.get("quantity"), str):
                raise ValueError("quantity must be a decimal string")
        return value

    @model_validator(mode="after")
    def require_unique_variants(self) -> PosOrderItemsReplace:
        if len({line.variant_id for line in self.items}) != len(self.items):
            raise ValueError("Each variant may appear only once in items")
        if len({line.variant_id for line in self.expected_items}) != len(self.expected_items):
            raise ValueError("Each variant may appear only once in expected_items")
        return self


class StockQuoteLineView(StockQuoteItem):
    sku: str
    name: str
    total: Decimal


class StockQuoteView(BaseModel):
    items: list[StockQuoteLineView]
    total: Decimal
    currency: str = "COP"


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


def _require_pos_stock_checkout_enabled(request: Request) -> None:
    if not request.app.state.settings.pos_stock_checkout_enabled:
        raise HTTPException(503, "POS stock checkout is temporarily unavailable")


def _ensure_unique_current_variants(items: list[OrderItem]) -> None:
    if len({item.variant_id for item in items}) != len(items):
        raise HTTPException(409, "Draft contains duplicate variants and cannot be edited safely")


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
    status: Literal["draft", "confirmed"] = Query("draft"),
) -> list[OrderView]:
    _, site = await _authorized_site(auth)
    _require_pos_orders_enabled(request)
    available = select(Order).where(
        Order.site_id == site.id,
        Order.company_id == site.company_id,
        Order.channel == "pos",
        Order.status == status,
    )
    if status == "confirmed":
        _require_pos_stock_checkout_enabled(request)
        available = available.where(
            ~select(OrderItem.id)
            .where(OrderItem.order_id == Order.id, OrderItem.stock_reservation_id.is_(None))
            .exists(),
        )
    orders = (
        await session.scalars(
            available.order_by(Order.created_at.desc(), Order.id).offset(offset).limit(limit)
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


async def _confirmed_stock_order(
    session: AsyncSession, site: PosSite, order_id: UUID, *, read: bool = False
) -> Order:
    order = await session.scalar(
        select(Order)
        .where(
            Order.id == order_id,
            Order.site_id == site.id,
            Order.company_id == site.company_id,
            Order.channel == "pos",
            Order.status == "confirmed",
        )
        .with_for_update(read=read)
    )
    if order is None:
        raise HTTPException(404, "Confirmed POS order not found")
    return order


@router.get("/{order_id}/stock-sale", response_model=StockSaleView)
async def read_stock_sale(
    order_id: UUID,
    request: Request,
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> StockSaleView:
    _, site = await _authorized_site(auth)
    _require_pos_stock_checkout_enabled(request)
    order = await _confirmed_stock_order(session, site, order_id, read=True)
    view, _ = await stock_sale_view(session, order)
    return view


@router.post("/{order_id}/payments", response_model=StockSaleView, status_code=201)
async def register_stock_payment(
    order_id: UUID,
    payload: PaymentInput,
    request: Request,
    idempotency_key: str = Header(
        ..., alias="Idempotency-Key", min_length=1, max_length=255, pattern=r"^[\x21-\x7e]+$"
    ),
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> StockSaleView:
    pos_session, site = await _authorized_site(auth)
    _require_pos_stock_checkout_enabled(request)
    order = await _confirmed_stock_order(session, site, order_id)
    return await settle_stock_sale(
        session, order, cast(UUID, pos_session.user_id), idempotency_key, payload
    )


@router.post("/{order_id}/deliver-stock", response_model=StockSaleView)
async def deliver_stock_sale(
    order_id: UUID,
    request: Request,
    idempotency_key: str = Header(
        ..., alias="Idempotency-Key", min_length=1, max_length=255, pattern=r"^[\x21-\x7e]+$"
    ),
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> StockSaleView:
    pos_session, site = await _authorized_site(auth)
    _require_pos_stock_checkout_enabled(request)
    order = await _confirmed_stock_order(session, site, order_id)
    return await settle_stock_sale(session, order, cast(UUID, pos_session.user_id), idempotency_key)


@router.get("/{order_id}/stock-quote", response_model=StockQuoteView)
async def quote_pos_stock(
    order_id: UUID,
    request: Request,
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> StockQuoteView:
    _, site = await _authorized_site(auth)
    _require_pos_stock_checkout_enabled(request)
    order = await session.scalar(
        select(Order)
        .where(
            Order.id == order_id,
            Order.site_id == site.id,
            Order.company_id == site.company_id,
            Order.channel == "pos",
            Order.status == "draft",
        )
        .with_for_update(read=True)
    )
    if order is None:
        raise HTTPException(404, "Draft order not found")
    prices = current_cop_price_by_variant(order.company_id, order.channel, datetime.now(UTC))
    rows = (
        await session.execute(
            select(OrderItem, CatalogVariant, prices.c.amount)
            .join(CatalogVariant, CatalogVariant.id == OrderItem.variant_id)
            .outerjoin(prices, prices.c.variant_id == OrderItem.variant_id)
            .where(OrderItem.order_id == order.id)
            .order_by(OrderItem.id)
        )
    ).all()
    if not 1 <= len(rows) <= 100:
        raise HTTPException(422, "Orders must contain between 1 and 100 stock items")
    quote = []
    for item, variant, amount in rows:
        if amount is None:
            raise HTTPException(409, "Exactly one positive COP price must be active")
        quote.append(
            StockQuoteLineView(
                item_id=item.id,
                quantity=item.quantity,
                unit_price=amount,
                sku=variant.sku,
                name=variant.name,
                total=_exact_cop_total(amount, item.quantity),
            )
        )
    return StockQuoteView(items=quote, total=sum((line.total for line in quote), Decimal("0")))


@router.post("/{order_id}/confirm-stock", response_model=ConfirmedOrderView)
async def confirm_pos_stock(
    order_id: UUID,
    payload: StockQuote,
    request: Request,
    idempotency_key: str = Header(
        ..., alias="Idempotency-Key", min_length=1, max_length=255, pattern=r"^[\x21-\x7e]+$"
    ),
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> ConfirmedOrderView:
    pos_session, site = await _authorized_site(auth)
    _require_pos_stock_checkout_enabled(request)
    return await confirm_stock_order(
        session,
        order_id,
        cast(UUID, pos_session.user_id),
        idempotency_key,
        PosStockConfirmation(site.id, cast(UUID, site.company_id), payload),
        reservations_enabled=request.app.state.settings.inventory_reservations_enabled,
    )


@router.put("/{order_id}/items", response_model=OrderView)
async def replace_pos_draft_items(
    order_id: UUID,
    payload: PosOrderItemsReplace,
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
            "order_id": str(order_id),
            "payload": payload.model_dump(mode="json"),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    scope = f"pos:orders:replace-items:{site.id}:{order_id}"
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

    order = await session.scalar(
        select(Order).where(Order.id == order_id, Order.site_id == site.id).with_for_update()
    )
    if order is None or order.channel != "pos" or order.status != "draft":
        raise HTTPException(404, "Draft order not found")

    variant_ids = [line.variant_id for line in payload.items]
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

    existing = list(
        (
            await session.scalars(
                select(OrderItem)
                .where(OrderItem.order_id == order.id)
                .order_by(OrderItem.id)
                .with_for_update()
            )
        ).all()
    )
    _ensure_unique_current_variants(existing)
    actual_snapshot = {item.variant_id: item.quantity for item in existing}
    expected_snapshot = {line.variant_id: line.quantity for line in payload.expected_items}
    if actual_snapshot != expected_snapshot:
        raise HTTPException(409, "Draft items changed since they were last read")

    existing_by_variant = {item.variant_id: item for item in existing}
    incoming_by_variant = {line.variant_id: line for line in payload.items}
    changed = False
    for item in existing:
        line = incoming_by_variant.get(item.variant_id)
        if line is None:
            await session.delete(item)
            changed = True
        elif item.quantity != line.quantity:
            item.quantity = line.quantity
            changed = True
    for line in payload.items:
        if line.variant_id not in existing_by_variant:
            session.add(
                OrderItem(order_id=order.id, variant_id=line.variant_id, quantity=line.quantity)
            )
            changed = True

    await session.flush()
    if changed:
        await record_operation(
            session,
            action="pos.order.draft_items_replaced",
            actor_id=cast(UUID, pos_session.user_id),
            resource_type="order",
            resource_id=order.id,
            company_id=cast(UUID, site.company_id),
        )
    response = await _view(session, order)
    key.response_status = 200
    key.response_body = response.model_dump(mode="json")
    key.completed_at = datetime.now(UTC)
    return response
