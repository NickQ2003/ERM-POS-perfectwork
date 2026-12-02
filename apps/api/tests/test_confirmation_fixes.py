"""Focused regression tests for stock-confirmation arithmetic and its rollout gate."""

from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.modules.orders.router import _exact_cop_total


def test_exact_cop_total_preserves_centavos_without_rounding() -> None:
    assert _exact_cop_total(Decimal("5.25"), Decimal("2")) == Decimal("10.50")


def test_exact_cop_total_rejects_fractional_centavo() -> None:
    with pytest.raises(HTTPException) as error:
        _exact_cop_total(Decimal("0.01"), Decimal("0.5"))

    assert error.value.status_code == 422
