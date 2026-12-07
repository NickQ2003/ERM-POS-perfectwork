"""Read-only POS catalog and shared-stock availability."""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal
from typing import cast
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Location, Party, PosAssignment, PosSession, PosSite, User
from app.db.session import get_session
from app.modules.catalog.models import CatalogProduct, CatalogVariant, ChannelProduct
from app.modules.catalog.prices import current_cop_price_by_variant
from app.modules.identity.router import _require_global_owner, current_user
from app.modules.inventory.models import InventoryBalance, InventoryReservation
from app.modules.pos.inventory_models import PosSiteStockScope
from app.modules.pos.router import current_pos

router = APIRouter(prefix="/pos/inventory", tags=["pos inventory"])
ALLOWED_PROFILES = {"cajero", "supervisor"}


class StockScopeInput(BaseModel):
    owner_party_id: UUID
    location_id: UUID


@router.get("/sites/{site_id}/stock-scope")
async def get_stock_scope(
    site_id: UUID,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str | None]:
    """Return an owner's configured stock scope, or null identifiers when absent."""
    await _require_global_owner(actor, session)
    if await session.get(PosSite, site_id) is None:
        raise HTTPException(404, "POS site not found")
    scope = await session.scalar(
        select(PosSiteStockScope).where(PosSiteStockScope.site_id == site_id)
    )
    return {
        "site_id": str(site_id),
        "owner_party_id": str(scope.owner_party_id) if scope else None,
        "location_id": str(scope.location_id) if scope else None,
    }


def _authorize(auth: tuple[PosSession, PosSite, PosAssignment]) -> tuple[PosSession, PosSite]:
    pos_session, site, assignment = auth
    if assignment.profile not in ALLOWED_PROFILES:
        raise HTTPException(403, "POS inventory access denied")
    return pos_session, site


@router.put("/sites/{site_id}/stock-scope")
async def set_stock_scope(
    site_id: UUID,
    payload: StockScopeInput,
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    """Owner-provisioned explicit one-pair stock scope for a site."""
    await _require_global_owner(actor, session)
    site = await session.scalar(select(PosSite).where(PosSite.id == site_id).with_for_update())
    if site is None:
        raise HTTPException(404, "POS site not found")
    party = await session.get(Party, payload.owner_party_id)
    if party is None or party.party_type != "natural_person":
        raise HTTPException(422, "Inventory owner must be an existing natural_person party")
    if await session.get(Location, payload.location_id) is None:
        raise HTTPException(422, "Inventory location not found")
    scope = await session.scalar(
        select(PosSiteStockScope).where(PosSiteStockScope.site_id == site_id).with_for_update()
    )
    if scope is None:
        scope = PosSiteStockScope(site_id=site_id, **payload.model_dump())
        session.add(scope)
    else:
        scope.owner_party_id = payload.owner_party_id
        scope.location_id = payload.location_id
    await session.flush()
    return {
        "site_id": str(site_id),
        "owner_party_id": str(scope.owner_party_id),
        "location_id": str(scope.location_id),
    }


@router.get("/catalog")
async def read_pos_catalog(
    request: Request,
    auth: tuple[PosSession, PosSite, PosAssignment] = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict[str, object]:
    """Published active POS variants with physical, reserved and available stock."""
    _, site = _authorize(auth)
    if not request.app.state.settings.pos_inventory_enabled:
        raise HTTPException(503, "POS inventory pilot is disabled")
    scope = await session.scalar(
        select(PosSiteStockScope).where(PosSiteStockScope.site_id == site.id)
    )
    if scope is None:
        raise HTTPException(409, "POS site stock scope is not configured")

    reserved_by_variant = (
        select(
            InventoryReservation.variant_id.label("variant_id"),
            func.sum(InventoryReservation.quantity).label("reserved"),
        )
        .where(
            InventoryReservation.owner_party_id == scope.owner_party_id,
            InventoryReservation.location_id == scope.location_id,
            InventoryReservation.status == "active",
        )
        .group_by(InventoryReservation.variant_id)
        .subquery()
    )
    prices = current_cop_price_by_variant(cast(UUID, site.company_id), "pos", datetime.now(UTC))
    rows = await session.execute(
        select(
            CatalogVariant,
            CatalogProduct,
            func.coalesce(InventoryBalance.quantity, Decimal("0")).label("physical"),
            func.coalesce(reserved_by_variant.c.reserved, Decimal("0")).label("reserved"),
            prices.c.amount,
        )
        .join(CatalogProduct, CatalogProduct.id == CatalogVariant.product_id)
        .join(ChannelProduct, ChannelProduct.variant_id == CatalogVariant.id)
        .outerjoin(
            InventoryBalance,
            (InventoryBalance.owner_party_id == scope.owner_party_id)
            & (InventoryBalance.variant_id == CatalogVariant.id)
            & (InventoryBalance.location_id == scope.location_id),
        )
        .outerjoin(
            reserved_by_variant,
            reserved_by_variant.c.variant_id == CatalogVariant.id,
        )
        .outerjoin(prices, prices.c.variant_id == CatalogVariant.id)
        .where(
            ChannelProduct.company_id == site.company_id,
            ChannelProduct.channel == "pos",
            ChannelProduct.is_published.is_(True),
            CatalogVariant.is_active.is_(True),
            CatalogVariant.deleted_at.is_(None),
            CatalogProduct.is_active.is_(True),
            CatalogProduct.deleted_at.is_(None),
        )
        .order_by(CatalogProduct.name, CatalogVariant.name, CatalogVariant.id)
        .limit(limit)
        .offset(offset)
    )
    items: list[dict[str, object]] = []
    for variant, product, physical, reserved, amount in rows:
        items.append(
            {
                "product_id": str(product.id),
                "product_name": product.name,
                "variant_id": str(variant.id),
                "sku": variant.sku,
                "variant_name": variant.name,
                "unit_price": str(amount) if amount is not None else None,
                "stock": {
                    "physical": str(physical),
                    "reserved": str(reserved),
                    "available": str(physical - reserved),
                },
            }
        )
    return {
        "items": items,
        "limit": limit,
        "offset": offset,
        "stock_checkout_enabled": request.app.state.settings.pos_stock_checkout_enabled,
    }
