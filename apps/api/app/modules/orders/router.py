"""Draft orders and experimental stock-only confirmation."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Environment
from app.db.models import Company, IdempotencyKey, Location, Party, Role, User, UserRole
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.cash.pos_models import PosCashSession
from app.modules.catalog.locks import lock_catalog_rows
from app.modules.catalog.models import (
    CatalogProduct,
    CatalogVariant,
    ChannelPrice,
    ChannelProduct,
)
from app.modules.catalog.prices import current_cop_price_conditions
from app.modules.customers.models import Customer
from app.modules.identity.router import current_user
from app.modules.inventory.models import (
    InventoryBalance,
    InventoryReservation,
    InventoryReservationEvent,
    InventoryReservationOperation,
)
from app.modules.inventory.schemas import ReservationView
from app.modules.orders.models import Order, OrderItem
from app.modules.pos.inventory_models import PosSiteStockScope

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
    customer_id: UUID | None = None
    channel: str = Field(pattern=r"^(pos|perfectwork_web|supercupos_web)$")
    items: list[OrderItemInput] = Field(min_length=1, max_length=100)


class OrderItemView(BaseModel):
    id: UUID
    variant_id: UUID
    quantity: Decimal
    unit_price_snapshot: Decimal | None = None
    total_snapshot: Decimal | None = None


class OrderItemQuantityUpdate(BaseModel):
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)

    @field_validator("quantity", mode="before")
    @classmethod
    def require_decimal_string(cls, value: object) -> object:
        if not isinstance(value, str):
            raise ValueError("quantity must be a decimal string")
        return value


class OrderView(BaseModel):
    id: UUID
    company_id: UUID
    customer_id: UUID | None = None
    channel: str
    status: str
    created_by: UUID
    created_at: datetime
    items: list[OrderItemView]


class StockAllocation(BaseModel):
    item_id: UUID
    owner_party_id: UUID
    location_id: UUID


class StockConfirmationInput(BaseModel):
    allocations: list[StockAllocation] = Field(min_length=1, max_length=100)


class StockQuoteItem(BaseModel):
    model_config = {"extra": "forbid"}
    item_id: UUID
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)
    unit_price: Decimal = Field(gt=0, max_digits=12, decimal_places=2)


class StockQuote(BaseModel):
    model_config = {"extra": "forbid"}
    items: list[StockQuoteItem] = Field(min_length=1, max_length=100)


@dataclass(frozen=True)
class PosStockConfirmation:
    site_id: UUID
    company_id: UUID
    quote: StockQuote


class ConfirmedOrderView(OrderView):
    confirmed_at: datetime
    prices: list[dict[str, object]]


def _exact_cop_total(unit_price: Decimal, quantity: Decimal) -> Decimal:
    total = unit_price * quantity
    quantized = total.quantize(Decimal("0.01"))
    if total != quantized:
        raise HTTPException(422, "COP total must be an exact number of centavos")
    if quantized >= Decimal("1e16"):
        raise HTTPException(422, "COP line total exceeds the supported amount")
    return quantized


async def _view(session: AsyncSession, order: Order) -> OrderView:
    items = (
        await session.scalars(
            select(OrderItem).where(OrderItem.order_id == order.id).order_by(OrderItem.id)
        )
    ).all()
    return OrderView(
        id=order.id,
        company_id=order.company_id,
        customer_id=order.customer_id,
        channel=order.channel,
        status=order.status,
        created_by=order.created_by,
        created_at=order.created_at,
        items=[
            OrderItemView(
                id=item.id,
                variant_id=item.variant_id,
                quantity=item.quantity,
                unit_price_snapshot=item.unit_price_snapshot,
                total_snapshot=item.total_snapshot,
            )
            for item in items
        ],
    )


@router.post("/{order_id}/confirm-stock", response_model=ConfirmedOrderView)
async def confirm_stock(
    order_id: UUID,
    payload: StockConfirmationInput,
    request: Request,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=255),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> ConfirmedOrderView:
    """Experimental stock reservation only; this is not a fiscal sale."""
    settings = request.app.state.settings
    if settings.environment != Environment.test or not settings.test_stock_confirmation_enabled:
        raise HTTPException(503, "Stock confirmation is temporarily unavailable")
    return await confirm_stock_order(
        session,
        order_id,
        actor.id,
        idempotency_key,
        payload,
        reservations_enabled=settings.inventory_reservations_enabled,
    )


async def confirm_stock_order(
    session: AsyncSession,
    order_id: UUID,
    actor_id: UUID,
    idempotency_key: str,
    payload: StockConfirmationInput | PosStockConfirmation,
    *,
    reservations_enabled: bool,
) -> ConfirmedOrderView:
    """Validate and reserve an order in one transaction for either entry point."""
    pos_context = payload if isinstance(payload, PosStockConfirmation) else None
    order_query = select(Order).where(Order.id == order_id)
    if pos_context is not None:
        order_query = order_query.where(
            Order.site_id == pos_context.site_id,
            Order.company_id == pos_context.company_id,
            Order.channel == "pos",
        )
        if await session.scalar(order_query.with_only_columns(Order.id)) is None:
            raise HTTPException(404, "Order not found")
    canonical = json.dumps(
        {
            "actor_id": str(actor_id),
            "order_id": str(order_id),
            "payload": (
                payload.model_dump(mode="json")
                if isinstance(payload, StockConfirmationInput)
                else {
                    "site_id": str(payload.site_id),
                    "quote": payload.quote.model_dump(mode="json"),
                }
            ),
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    fingerprint = hashlib.sha256(canonical.encode()).hexdigest()
    scope = f"orders:confirm-stock:{order_id}"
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
        raise HTTPException(409, "Idempotency-Key conflict")
    if key.response_body is not None:
        return ConfirmedOrderView.model_validate(key.response_body)

    order = await session.scalar(order_query.with_for_update())
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != "draft":
        raise HTTPException(409, "Only draft orders can be confirmed")
    items = list(
        (
            await session.scalars(
                select(OrderItem)
                .where(OrderItem.order_id == order.id)
                .order_by(OrderItem.id)
                .with_for_update()
            )
        ).all()
    )
    if not reservations_enabled:
        raise HTTPException(503, "Inventory reservations are disabled")
    if not 1 <= len(items) <= 100:
        raise HTTPException(422, "Orders must contain between 1 and 100 stock items")
    quoted = {}
    if isinstance(payload, StockConfirmationInput):
        allocations = {allocation.item_id: allocation for allocation in payload.allocations}
        if len(allocations) != len(payload.allocations) or set(allocations) != {
            item.id for item in items
        }:
            raise HTTPException(422, "Provide exactly one allocation for every order item")
    else:
        quoted = {line.item_id: line for line in payload.quote.items}
        if len(quoted) != len(payload.quote.items) or {
            line.item_id: line.quantity for line in quoted.values()
        } != {item.id: item.quantity for item in items}:
            raise HTTPException(409, "Draft items changed since the quote")
        cash_session = await session.scalar(
            select(PosCashSession.id)
            .where(PosCashSession.site_id == payload.site_id, PosCashSession.status == "open")
            .with_for_update()
        )
        if cash_session is None:
            raise HTTPException(409, "An open POS cash session is required")
        stock_scope = await session.scalar(
            select(PosSiteStockScope)
            .where(PosSiteStockScope.site_id == payload.site_id)
            .with_for_update()
        )
        if stock_scope is None:
            raise HTTPException(409, "POS site stock scope is not configured")
        allocations = {
            item.id: StockAllocation(
                item_id=item.id,
                owner_party_id=stock_scope.owner_party_id,
                location_id=stock_scope.location_id,
            )
            for item in items
        }

    now = datetime.now(UTC)
    prices: list[dict[str, object]] = []
    # Acquire catalog row advisory locks globally by UUID before row locks. Catalog
    # mutation routes use the same catalog-row key to prevent lock-order inversions.
    variant_ids = sorted({item.variant_id for item in items}, key=str)
    variants_by_id: dict[UUID, CatalogVariant] = {}
    for variant_id in variant_ids:
        variant = await session.scalar(
            select(CatalogVariant).where(CatalogVariant.id == variant_id)
        )
        if variant is None:
            raise HTTPException(422, "Variant must be active and not deleted")
        variants_by_id[variant_id] = variant
    await lock_catalog_rows(
        session,
        {
            row_id
            for variant in variants_by_id.values()
            for row_id in (variant.id, variant.product_id)
        },
    )

    price_lock_keys = sorted(
        {
            "catalog-price:"
            + ":".join(map(str, (item.variant_id, order.company_id, order.channel)))
            for item in items
        }
    )
    for lock_key in price_lock_keys:
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": lock_key}
        )

    # Validate all commercial and inventory identities before making any writes.
    work: list[tuple[OrderItem, StockAllocation, Decimal]] = []
    for item in items:
        variant = await session.scalar(
            select(CatalogVariant).where(CatalogVariant.id == item.variant_id).with_for_update()
        )
        if variant is None or not variant.is_active or variant.deleted_at is not None:
            raise HTTPException(422, "Variant must be active and not deleted")
        product = await session.scalar(
            select(CatalogProduct).where(CatalogProduct.id == variant.product_id).with_for_update()
        )
        if product is None or not product.is_active or product.deleted_at is not None:
            raise HTTPException(422, "Product must be active and not deleted")
        if product.product_type != "sellable":
            raise HTTPException(422, "Only explicit sellable stock variants can be confirmed")
        from app.modules.bom.models import BomTemplate

        if (
            await session.scalar(
                select(BomTemplate.id).where(BomTemplate.variant_id == item.variant_id)
            )
            is not None
        ):
            raise HTTPException(422, "Manufactured or customized variants are not supported")
        published = await session.scalar(
            select(ChannelProduct.id).where(
                ChannelProduct.variant_id == item.variant_id,
                ChannelProduct.company_id == order.company_id,
                ChannelProduct.channel == order.channel,
                ChannelProduct.is_published.is_(True),
            )
        )
        if published is None:
            raise HTTPException(422, "Variant is not published for this company and channel")
        matches = list(
            (
                await session.scalars(
                    select(ChannelPrice)
                    .where(
                        ChannelPrice.variant_id == item.variant_id,
                        *current_cop_price_conditions(order.company_id, order.channel, now),
                    )
                    .order_by(ChannelPrice.id)
                    .with_for_update()
                )
            ).all()
        )
        if len(matches) != 1 or matches[0].amount <= 0:
            raise HTTPException(409, "Exactly one positive COP price must be active")
        expected = quoted.get(item.id)
        if expected is not None and expected.unit_price != matches[0].amount:
            raise HTTPException(409, "Unit price changed since the quote")
        allocation = allocations[item.id]
        party = await session.get(Party, allocation.owner_party_id)
        if party is None or party.party_type != "natural_person":
            raise HTTPException(422, "Explicit owner must be a natural_person party")
        if await session.get(Location, allocation.location_id) is None:
            raise HTTPException(422, "Explicit inventory location does not exist")
        work.append((item, allocation, matches[0].amount))

    # Lock exact stock advisory keys shared with inventory mutations, globally ordered.
    lock_keys = sorted(
        {
            "inventory-stock:"
            + ":".join(map(str, (a.owner_party_id, item.variant_id, a.location_id)))
            for item, a, _ in work
        }
    )
    for lock_key in lock_keys:
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": lock_key}
        )

    demand_by_stock_key: dict[tuple[UUID, UUID, UUID], Decimal] = {}
    for item, allocation, _ in work:
        stock_key = (allocation.owner_party_id, item.variant_id, allocation.location_id)
        demand_by_stock_key[stock_key] = (
            demand_by_stock_key.get(stock_key, Decimal("0")) + item.quantity
        )

    for owner_id, variant_id, location_id in sorted(
        demand_by_stock_key, key=lambda key: tuple(map(str, key))
    ):
        allocation_demand = demand_by_stock_key[(owner_id, variant_id, location_id)]
        physical = await session.scalar(
            select(InventoryBalance.quantity).where(
                InventoryBalance.owner_party_id == owner_id,
                InventoryBalance.variant_id == variant_id,
                InventoryBalance.location_id == location_id,
            )
        ) or Decimal("0")
        reserved = await session.scalar(
            select(func.coalesce(func.sum(InventoryReservation.quantity), 0)).where(
                InventoryReservation.owner_party_id == owner_id,
                InventoryReservation.variant_id == variant_id,
                InventoryReservation.location_id == location_id,
                InventoryReservation.status == "active",
            )
        ) or Decimal("0")
        if physical - reserved < allocation_demand:
            raise HTTPException(409, "Insufficient available inventory")

    for item, allocation, unit_price in work:
        total = _exact_cop_total(unit_price, item.quantity)
        item.unit_price_snapshot = unit_price
        item.total_snapshot = total
        reservation_key = f"order-confirm:{order.id}:{item.id}"
        reservation = InventoryReservation(
            owner_party_id=allocation.owner_party_id,
            variant_id=item.variant_id,
            location_id=allocation.location_id,
            quantity=item.quantity,
            reference=f"order:{order.id}:item:{item.id}",
            reason="Experimental stock order confirmation",
            idempotency_key=reservation_key,
            request_fingerprint=hashlib.sha256(reservation_key.encode()).hexdigest(),
            created_by=actor_id,
        )
        session.add(reservation)
        await session.flush()
        item.stock_reservation_id = reservation.id
        session.add(
            InventoryReservationOperation(
                scope="reserve",
                idempotency_key=reservation_key,
                actor_id=actor_id,
                request_fingerprint=reservation.request_fingerprint,
                reservation_id=reservation.id,
                response_body=ReservationView.model_validate(
                    reservation, from_attributes=True
                ).model_dump(mode="json"),
            )
        )
        session.add(
            InventoryReservationEvent(
                reservation_id=reservation.id, action="reserved", actor_id=actor_id
            )
        )
        prices.append(
            {
                "item_id": str(item.id),
                "unit_price": str(unit_price),
                "total": str(total),
                "currency": "COP",
            }
        )

    order.status = "confirmed"
    order.confirmed_at = now
    await session.flush()
    await record_operation(
        session,
        action="order.stock_confirmed",
        actor_id=actor_id,
        resource_type="order",
        resource_id=order.id,
        company_id=order.company_id,
    )
    base = await _view(session, order)
    response = ConfirmedOrderView(**base.model_dump(), confirmed_at=now, prices=prices)
    key.response_status = 200
    key.response_body = response.model_dump(mode="json")
    key.completed_at = now
    return response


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
    canonical_payload = payload.model_dump(mode="json")
    # Preserve the pre-0019 fingerprint for requests without a customer.
    if payload.customer_id is None:
        canonical_payload.pop("customer_id")
    canonical_request = json.dumps(
        {"actor_id": str(actor.id), "payload": canonical_payload},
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

    # Mutable business state is checked only for a first execution, never on replay.
    if await session.get(Company, payload.company_id) is None:
        raise HTTPException(422, "Company does not exist")
    if payload.customer_id is not None:
        customer = await session.scalar(
            select(Customer)
            .where(Customer.id == payload.customer_id, Customer.deleted_at.is_(None))
            .with_for_update()
        )
        if customer is None:
            raise HTTPException(422, "Customer does not exist or is deleted")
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

    order = Order(
        company_id=payload.company_id,
        customer_id=payload.customer_id,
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
    status: Literal["draft", "confirmed"] = "draft",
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


@router.post("/{order_id}/items", response_model=OrderItemView, status_code=201)
async def add_order_item(
    order_id: UUID,
    payload: OrderItemInput,
    idempotency_key: str = Header(
        ...,
        alias="Idempotency-Key",
        min_length=1,
        max_length=255,
        pattern=r"^[\x21-\x7e]+$",
    ),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> OrderItemView:
    canonical_request = json.dumps(
        {
            "actor_id": str(actor.id),
            "action": "order_item.added",
            "order_id": str(order_id),
            "payload": payload.model_dump(mode="json"),
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    fingerprint = hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    scope = f"orders:add-item:{order_id}"
    await session.execute(
        insert(IdempotencyKey)
        .values(scope=scope, idempotency_key=idempotency_key, request_fingerprint=fingerprint)
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    stored_key = await session.scalar(
        select(IdempotencyKey)
        .where(IdempotencyKey.scope == scope, IdempotencyKey.idempotency_key == idempotency_key)
        .with_for_update()
    )
    if stored_key is None:
        raise HTTPException(500, "Unable to reserve idempotency key")
    if stored_key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key was already used for a different request")
    if stored_key.response_body is not None:
        await session.commit()
        return OrderItemView.model_validate(stored_key.response_body)

    order = await session.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != "draft":
        raise HTTPException(409, "Only draft orders can be edited")
    variant = await session.get(CatalogVariant, payload.variant_id)
    if variant is None or not variant.is_active or variant.deleted_at is not None:
        raise HTTPException(422, "Variant must be active and not deleted")
    product = await session.get(CatalogProduct, variant.product_id)
    if product is None or not product.is_active or product.deleted_at is not None:
        raise HTTPException(422, "Variant must belong to an active product")
    publication = await session.scalar(
        select(ChannelProduct.id).where(
            ChannelProduct.variant_id == payload.variant_id,
            ChannelProduct.company_id == order.company_id,
            ChannelProduct.channel == order.channel,
            ChannelProduct.is_published.is_(True),
        )
    )
    if publication is None:
        raise HTTPException(422, "Variant must be published for this company and channel")

    item = OrderItem(order_id=order.id, variant_id=payload.variant_id, quantity=payload.quantity)
    session.add(item)
    await session.flush()
    await record_operation(
        session,
        action="order_item.added",
        actor_id=actor.id,
        resource_type="order_item",
        resource_id=item.id,
        company_id=order.company_id,
    )
    response = OrderItemView(id=item.id, variant_id=item.variant_id, quantity=item.quantity)
    stored_key.response_status = 201
    stored_key.response_body = response.model_dump(mode="json")
    stored_key.completed_at = datetime.now(UTC)
    await session.commit()
    return response


@router.patch("/{order_id}/items/{item_id}", response_model=OrderItemView)
async def update_order_item_quantity(
    order_id: UUID,
    item_id: UUID,
    payload: OrderItemQuantityUpdate,
    idempotency_key: str = Header(
        ...,
        alias="Idempotency-Key",
        min_length=1,
        max_length=255,
        pattern=r"^[\x21-\x7e]+$",
    ),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> OrderItemView:
    canonical_request = json.dumps(
        {
            "actor_id": str(actor.id),
            "action": "order_item.quantity_updated",
            "order_id": str(order_id),
            "item_id": str(item_id),
            "payload": payload.model_dump(mode="json"),
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    fingerprint = hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    scope = f"orders:update-item:{order_id}:{item_id}"
    await session.execute(
        insert(IdempotencyKey)
        .values(scope=scope, idempotency_key=idempotency_key, request_fingerprint=fingerprint)
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    stored_key = await session.scalar(
        select(IdempotencyKey)
        .where(IdempotencyKey.scope == scope, IdempotencyKey.idempotency_key == idempotency_key)
        .with_for_update()
    )
    if stored_key is None:
        raise HTTPException(500, "Unable to reserve idempotency key")
    if stored_key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key was already used for a different request")
    if stored_key.response_body is not None:
        await session.commit()
        return OrderItemView.model_validate(stored_key.response_body)

    order = await session.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != "draft":
        raise HTTPException(409, "Only draft orders can be edited")
    item = await session.scalar(
        select(OrderItem)
        .where(OrderItem.id == item_id, OrderItem.order_id == order.id)
        .with_for_update()
    )
    if item is None:
        raise HTTPException(404, "Order item not found")
    item.quantity = payload.quantity
    await session.flush()
    await record_operation(
        session,
        action="order_item.quantity_updated",
        actor_id=actor.id,
        resource_type="order_item",
        resource_id=item.id,
        company_id=order.company_id,
    )
    response = OrderItemView(id=item.id, variant_id=item.variant_id, quantity=item.quantity)
    stored_key.response_status = 200
    stored_key.response_body = response.model_dump(mode="json")
    stored_key.completed_at = datetime.now(UTC)
    await session.commit()
    return response


@router.delete("/{order_id}/items/{item_id}", status_code=204)
async def delete_order_item(
    order_id: UUID,
    item_id: UUID,
    idempotency_key: str = Header(
        ...,
        alias="Idempotency-Key",
        min_length=1,
        max_length=255,
        pattern=r"^[\x21-\x7e]+$",
    ),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    canonical_request = json.dumps(
        {
            "actor_id": str(actor.id),
            "action": "order_item.deleted",
            "order_id": str(order_id),
            "item_id": str(item_id),
        },
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    fingerprint = hashlib.sha256(canonical_request.encode("utf-8")).hexdigest()
    scope = "orders:delete-item"
    await session.execute(
        insert(IdempotencyKey)
        .values(scope=scope, idempotency_key=idempotency_key, request_fingerprint=fingerprint)
        .on_conflict_do_nothing(
            index_elements=[IdempotencyKey.scope, IdempotencyKey.idempotency_key]
        )
    )
    stored_key = await session.scalar(
        select(IdempotencyKey)
        .where(IdempotencyKey.scope == scope, IdempotencyKey.idempotency_key == idempotency_key)
        .with_for_update()
    )
    if stored_key is None:
        raise HTTPException(500, "Unable to reserve idempotency key")
    if stored_key.request_fingerprint != fingerprint:
        raise HTTPException(409, "Idempotency-Key was already used for a different request")
    if stored_key.response_status is not None:
        await session.commit()
        return Response(status_code=stored_key.response_status)

    order = await session.scalar(select(Order).where(Order.id == order_id).with_for_update())
    if order is None:
        raise HTTPException(404, "Order not found")
    if order.status != "draft":
        raise HTTPException(409, "Only draft orders can be edited")
    item = await session.scalar(
        select(OrderItem)
        .where(OrderItem.id == item_id, OrderItem.order_id == order.id)
        .with_for_update()
    )
    if item is None:
        raise HTTPException(404, "Order item not found")
    item_count = await session.scalar(
        select(func.count()).select_from(OrderItem).where(OrderItem.order_id == order.id)
    )
    if item_count is None or item_count <= 1:
        raise HTTPException(409, "A draft order must contain at least one item")

    await session.delete(item)
    await session.flush()
    await record_operation(
        session,
        action="order_item.deleted",
        actor_id=actor.id,
        resource_type="order_item",
        resource_id=item.id,
        company_id=order.company_id,
    )
    stored_key.response_status = 204
    stored_key.response_body = {}
    stored_key.completed_at = datetime.now(UTC)
    await session.commit()
    return Response(status_code=204)
