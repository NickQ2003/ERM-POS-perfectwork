"""Deterministic PostgreSQL interleavings for stock confirmation/catalog races.

These tests intentionally use the test-only confirmation gate and require the
dedicated ephemeral identity_test database (TEST_DATABASE_URL).
"""

from __future__ import annotations

import asyncio
from uuid import UUID

import pytest
from sqlalchemy import select, text

# Reuse the guarded PostgreSQL fixture and its seeded-data helpers; that fixture
# refuses any database other than the dedicated identity_test database.
pytest_plugins = ("test_order_confirmation_critical",)


@pytest.mark.integration
@pytest.mark.parametrize("confirmation_http", [True], indirect=True)
async def test_confirm_waits_for_bom_created_while_confirmation_is_at_catalog_lock(
    confirmation_http,
) -> None:
    """A BOM committed during confirm's advisory-lock wait must be rechecked."""
    from sqlalchemy import event

    from app.modules.bom.models import BomTemplate
    from test_order_confirmation_critical import _catalog, _order, _owner, _payload

    client, factory = confirmation_http
    auth, actor_id = await _owner(client, factory)
    company, owner, location, variants = await _catalog(factory, actor_id)
    order_id, item_ids = await _order(factory, actor_id, company, variants, ("1",))
    variant_id = UUID(variants[0])
    confirm_at_lock = asyncio.Event()

    def observe_lock(_conn, _cursor, statement, _params, _context, _many) -> None:
        if "pg_advisory_xact_lock" in statement and f"catalog-row:{variant_id}" in str(_params):
            confirm_at_lock.set()

    event.listen(factory.kw["bind"].sync_engine, "before_cursor_execute", observe_lock)
    try:
        async with factory() as blocker:
            # Hold the variant catalog key so confirmation pauses before its BOM query.
            await blocker.execute(
                text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                {"key": f"catalog-row:{variant_id}"},
            )
            confirm_at_lock.clear()
            task = asyncio.create_task(
                client.post(
                    f"/api/v1/orders/{order_id}/confirm-stock",
                    json=_payload(item_ids, owner, location),
                    headers={**auth, "Idempotency-Key": "bom-race"},
                )
            )
            await asyncio.wait_for(confirm_at_lock.wait(), timeout=5)
            try:
                # The lock holder writes and commits, as the BOM path would.
                # A second HTTP request here would wait on the lock we hold.
                async with asyncio.timeout(15):
                    await confirm_at_lock.wait()
                    blocker.add(BomTemplate(variant_id=variant_id, created_by=actor_id))
                    await blocker.commit()
                    response = await task
            finally:
                if not task.done():
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
        assert response.status_code == 422, response.text
        async with factory() as session:
            assert (
                await session.scalar(
                    select(BomTemplate.id).where(BomTemplate.variant_id == variant_id)
                )
                is not None
            )
    finally:
        event.remove(factory.kw["bind"].sync_engine, "before_cursor_execute", observe_lock)
