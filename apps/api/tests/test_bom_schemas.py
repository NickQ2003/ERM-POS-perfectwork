from __future__ import annotations

from decimal import Decimal
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.modules.bom.schemas import BomVersionCreate, TheoreticalCalculation


def test_bom_accepts_explicit_decimal_component_amounts() -> None:
    payload = BomVersionCreate.model_validate(
        {"components": [{"variant_id": str(uuid4()), "quantity": "0.125000", "unit": "m"}]}
    )
    assert payload.components[0].quantity == Decimal("0.125000")


def test_bom_rejects_zero_quantity_and_unknown_conversion_fields() -> None:
    component = {"variant_id": str(uuid4()), "quantity": "0", "unit": "kg"}
    with pytest.raises(ValidationError):
        BomVersionCreate.model_validate({"components": [component]})
    with pytest.raises(ValidationError):
        BomVersionCreate.model_validate(
            {"components": [{**component, "quantity": "1", "conversion_factor": "2"}]}
        )


def test_theoretical_calculation_uses_decimal_without_rounding() -> None:
    request = TheoreticalCalculation(quantity="2.5")
    assert request.quantity * Decimal("0.125") == Decimal("0.3125")
