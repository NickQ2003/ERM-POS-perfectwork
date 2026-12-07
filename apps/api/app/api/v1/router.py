"""Aggregate router for API v1.

Business modules register their routers here as they are delivered by the
sprints (identity/RBAC, catalog, inventory, ...). The versioned prefix is
applied by the application factory.
"""

from __future__ import annotations

from fastapi import APIRouter, Request

from app.core.config import Settings
from app.modules.audit_router import router as audit_router
from app.modules.bom.router import router as bom_router
from app.modules.cash.pos_router import router as pos_cash_router
from app.modules.cash.router import router as cash_router
from app.modules.catalog.router import router as catalog_router
from app.modules.customers.router import router as customers_router
from app.modules.entities.router import router as entities_router
from app.modules.identity.router import router as identity_router
from app.modules.inventory.router import router as inventory_router
from app.modules.orders.router import router as orders_router
from app.modules.pos.inventory_router import router as pos_inventory_router
from app.modules.pos.orders_router import router as pos_orders_router
from app.modules.pos.router import router as pos_router
from app.modules.workflows.product_pipeline import router as product_pipeline_router
from app.modules.workflows.router import router as workflows_router

api_router = APIRouter()
api_router.include_router(identity_router)
api_router.include_router(pos_router)
api_router.include_router(pos_cash_router)
api_router.include_router(pos_inventory_router)
api_router.include_router(pos_orders_router)
api_router.include_router(entities_router)
api_router.include_router(catalog_router)
api_router.include_router(bom_router)
api_router.include_router(cash_router)
api_router.include_router(customers_router)
api_router.include_router(audit_router)
api_router.include_router(inventory_router)
api_router.include_router(orders_router)
api_router.include_router(workflows_router)
api_router.include_router(product_pipeline_router)


@api_router.get("/service-info", tags=["system"], summary="API metadata")
async def service_info(request: Request) -> dict[str, str]:
    """Return basic metadata about the running API."""

    settings: Settings = request.app.state.settings
    return {
        "name": settings.app_name,
        "version": settings.app_version,
        "environment": settings.environment.value,
        "api_version": "v1",
    }
