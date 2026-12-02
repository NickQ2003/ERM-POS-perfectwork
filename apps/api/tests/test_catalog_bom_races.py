"""PostgreSQL lock-order regressions for catalog/BOM mutations."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from uuid import UUID

import pytest
from sqlalchemy import event, select, text

pytest_plugins = ("test_order_confirmation_critical",)


@pytest.mark.integration
@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_bom_and_confirmation_serialize_without_deadlock(confirmation_http) -> None:
    from app.modules.bom.models import BomTemplate
    from test_order_confirmation_critical import _catalog, _order, _owner, _payload

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner_id, location_id, variants = await _catalog(factory, actor_id)
    order_id, item_ids = await _order(factory, actor_id, company, variants, ("1",))
    variant_id = UUID(variants[0])
    both_waiting_on_lock = asyncio.Event()
    lock_requests = 0

    def observe(_conn, _cursor, statement, params, _context, _many) -> None:
        nonlocal lock_requests
        if "pg_advisory_xact_lock" in statement and f"catalog-row:{variant_id}" in str(params):
            lock_requests += 1
            if lock_requests == 2:
                both_waiting_on_lock.set()

    event.listen(factory.kw["bind"].sync_engine, "before_cursor_execute", observe)
    try:
        async with factory() as blocker:
            await blocker.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                {"key": f"catalog-row:{variant_id}"},
            )
            bom_task = asyncio.create_task(
                client.post(
                    f"/api/v1/bom/variants/{variant_id}/versions",
                    json={
                        "components": [{"variant_id": variants[0], "quantity": "1", "unit": "unit"}]
                    },
                    headers=auth,
                )
            )
            confirmation_task = asyncio.create_task(
                client.post(
                    f"/api/v1/orders/{order_id}/confirm-stock",
                    json=_payload(item_ids, owner_id, location_id),
                    headers={**auth, "Idempotency-Key": "bom-race"},
                )
            )
            await asyncio.wait_for(both_waiting_on_lock.wait(), timeout=5)
            assert not bom_task.done()
            assert not confirmation_task.done()
            await blocker.rollback()
            bom_response, confirmation_response = await asyncio.wait_for(
                asyncio.gather(bom_task, confirmation_task), timeout=5
            )
        assert bom_response.status_code == 201, bom_response.text
        assert confirmation_response.status_code in {200, 422}, confirmation_response.text
        async with factory() as session:
            assert (
                await session.scalar(
                    select(BomTemplate.id).where(BomTemplate.variant_id == variant_id)
                )
                is not None
            )
    finally:
        event.remove(factory.kw["bind"].sync_engine, "before_cursor_execute", observe)


@pytest.mark.integration
@pytest.mark.parametrize("inactive_state", ["inactive", "soft_deleted"])
async def test_create_variant_rechecks_product_state_after_row_lock(
    confirmation_http, inactive_state: str
) -> None:
    from app.modules.catalog.models import CatalogProduct
    from test_order_confirmation_critical import _catalog, _owner

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    _company, _owner_id, _location, variants = await _catalog(factory, actor_id)
    async with factory() as session:
        from app.modules.catalog.models import CatalogVariant

        variant = await session.get(CatalogVariant, UUID(variants[0]))
        assert variant is not None
        product_id = variant.product_id

    blocked_on_product = asyncio.Event()

    def observe(_conn, _cursor, statement, _params, _context, _many) -> None:
        if "FOR UPDATE" in statement and "catalog_products" in statement:
            blocked_on_product.set()

    event.listen(factory.kw["bind"].sync_engine, "before_cursor_execute", observe)
    try:
        async with factory() as editor:
            product = await editor.get(CatalogProduct, product_id)
            assert product is not None
            if inactive_state == "inactive":
                product.is_active = False
            else:
                product.deleted_at = datetime.now(UTC)
            await editor.flush()
            task = asyncio.create_task(
                client.post(
                    f"/api/v1/catalog/products/{product_id}/variants",
                    json={"sku": f"RACE-{product_id}", "name": "New variant"},
                    headers=auth,
                )
            )
            await asyncio.wait_for(blocked_on_product.wait(), timeout=5)
            await editor.commit()
            response = await asyncio.wait_for(task, timeout=5)
        assert response.status_code == 404, response.text
    finally:
        event.remove(factory.kw["bind"].sync_engine, "before_cursor_execute", observe)
