"""Isolated contract tests for the POS draft-order API."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.db.models import PosAssignment, PosSession, PosSite
from app.modules.pos.orders_router import (
    PosOrderCreate,
    PosOrderItemsReplace,
    _authorized_site,
    _ensure_unique_current_variants,
    _require_pos_orders_enabled,
    router,
)


def test_pos_order_payload_requires_uuid_variants_and_positive_decimal_strings() -> None:
    variant_id = uuid4()
    payload = PosOrderCreate.model_validate(
        {"items": [{"variant_id": str(variant_id), "quantity": "1.250000"}]}
    )
    assert payload.items[0].variant_id == variant_id
    assert str(payload.items[0].quantity) == "1.250000"

    with pytest.raises(ValidationError):
        PosOrderCreate.model_validate({"items": [{"variant_id": "not-a-uuid", "quantity": "1"}]})
    with pytest.raises(ValidationError):
        PosOrderCreate.model_validate({"items": [{"variant_id": str(variant_id), "quantity": "0"}]})
    with pytest.raises(ValidationError):
        PosOrderCreate.model_validate(
            {"items": [{"variant_id": str(variant_id), "quantity": "1.1234567"}]}
        )
    with pytest.raises(ValidationError):
        PosOrderCreate.model_validate({"items": [{"variant_id": str(variant_id), "quantity": 1}]})
    with pytest.raises(ValidationError):
        PosOrderCreate.model_validate(
            {
                "company_id": str(uuid4()),
                "channel": "perfectwork_web",
                "items": [{"variant_id": str(variant_id), "quantity": "1"}],
            }
        )


def test_pos_order_replace_requires_a_unique_nonempty_decimal_snapshot() -> None:
    first, second = uuid4(), uuid4()
    payload = PosOrderItemsReplace.model_validate(
        {
            "items": [{"variant_id": str(first), "quantity": "2.000000"}],
            "expected_items": [
                {"variant_id": str(first), "quantity": "1.000000"},
                {"variant_id": str(second), "quantity": "0.500000"},
            ],
        }
    )
    assert payload.expected_items[0].quantity == payload.items[0].quantity / 2
    with pytest.raises(ValidationError):
        PosOrderItemsReplace.model_validate(
            {
                "items": [{"variant_id": str(first), "quantity": "1"}],
                "expected_items": [
                    {"variant_id": str(first), "quantity": "1"},
                    {"variant_id": str(first), "quantity": "2"},
                ],
            }
        )


def test_pos_order_replace_rejects_duplicate_variants_in_current_rows() -> None:
    variant_id = uuid4()
    rows = [
        SimpleNamespace(variant_id=variant_id),
        SimpleNamespace(variant_id=variant_id),
    ]
    with pytest.raises(HTTPException) as error:
        _ensure_unique_current_variants(rows)  # type: ignore[arg-type]
    assert error.value.status_code == 409


@pytest.mark.parametrize("profile", ["cajero", "supervisor"])
async def test_pos_order_authorization_allows_cashier_and_supervisor(profile: str) -> None:
    pos_session, site = PosSession(), PosSite()
    assignment = PosAssignment(profile=profile)
    assert await _authorized_site((pos_session, site, assignment)) == (pos_session, site)


async def test_pos_order_authorization_rejects_other_profiles() -> None:
    with pytest.raises(HTTPException) as error:
        await _authorized_site((PosSession(), PosSite(), PosAssignment(profile="inventario")))
    assert error.value.status_code == 403


def test_pos_order_router_exposes_create_list_detail_and_replace_items() -> None:
    assert {(route.path, tuple(sorted(route.methods or ()))) for route in router.routes} == {
        ("/pos/orders", ("GET",)),
        ("/pos/orders", ("POST",)),
        ("/pos/orders/{order_id}", ("GET",)),
        ("/pos/orders/{order_id}/items", ("PUT",)),
        ("/pos/orders/{order_id}/stock-quote", ("GET",)),
        ("/pos/orders/{order_id}/confirm-stock", ("POST",)),
        ("/pos/orders/{order_id}/stock-sale", ("GET",)),
        ("/pos/orders/{order_id}/payments", ("POST",)),
        ("/pos/orders/{order_id}/deliver-stock", ("POST",)),
    }


def test_pos_orders_pilot_guard_defaults_disabled_and_allows_enabled() -> None:
    disabled = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(settings=object())))
    with pytest.raises(HTTPException) as error:
        _require_pos_orders_enabled(disabled)  # type: ignore[arg-type]
    assert error.value.status_code == 503

    enabled = SimpleNamespace(
        app=SimpleNamespace(
            state=SimpleNamespace(settings=SimpleNamespace(pos_orders_enabled=True))
        )
    )
    _require_pos_orders_enabled(enabled)  # type: ignore[arg-type]
