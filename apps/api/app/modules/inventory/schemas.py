"""Inventory API contracts."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator


class MovementInput(BaseModel):
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    movement_type: Literal["receipt", "issue", "adjustment"]
    quantity: Decimal
    reason: str = Field(min_length=1, max_length=500)
    idempotency_key: str = Field(min_length=1, max_length=255)

    @field_validator("quantity")
    @classmethod
    def quantity_not_zero(cls, value: Decimal) -> Decimal:
        if not value.is_finite() or value == 0:
            raise ValueError("quantity must be a finite non-zero decimal")
        exponent = value.as_tuple().exponent
        if abs(value) >= Decimal("1000000000000") or not isinstance(exponent, int) or exponent < -6:
            raise ValueError("quantity exceeds NUMERIC(18,6) precision")
        return value

    @field_validator("reason", "idempotency_key")
    @classmethod
    def strip_nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("value must not be blank")
        return value

    @model_validator(mode="after")
    def validate_direction(self) -> MovementInput:
        if self.movement_type == "receipt" and self.quantity < 0:
            raise ValueError("receipt quantity must be positive")
        if self.movement_type == "issue" and self.quantity > 0:
            raise ValueError("issue quantity must be negative")
        return self


class MovementView(BaseModel):
    id: UUID
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    movement_type: str
    quantity: Decimal
    balance_after: Decimal
    reason: str
    idempotency_key: str
    created_at: datetime


class AvailabilityView(BaseModel):
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    physical: Decimal
    # Null means reservation accounting is not implemented; do not imply zero reservations.
    reserved: Decimal | None = None
    # Null means spendable stock cannot be calculated yet.
    available: Decimal | None = None


class InventoryPartyView(BaseModel):
    id: UUID
    display_name: str


class InventoryLocationView(BaseModel):
    id: UUID
    name: str
