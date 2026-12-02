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


class ReservationInput(BaseModel):
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    quantity: Decimal
    reference: str = Field(min_length=1, max_length=255)
    reason: str = Field(min_length=1, max_length=500)
    idempotency_key: str = Field(min_length=1, max_length=255)

    @field_validator("quantity")
    @classmethod
    def positive_decimal(cls, value: Decimal) -> Decimal:
        exponent = value.as_tuple().exponent
        if (
            not value.is_finite()
            or value <= 0
            or value >= Decimal("1000000000000")
            or not isinstance(exponent, int)
            or exponent < -6
        ):
            raise ValueError("quantity must be positive and fit NUMERIC(18,6)")
        return value

    @field_validator("reference", "reason", "idempotency_key")
    @classmethod
    def nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("value must not be blank")
        return value


class ReservationView(BaseModel):
    model_config = {"from_attributes": True}

    id: UUID
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    quantity: Decimal
    reference: str
    reason: str
    status: str
    idempotency_key: str
    created_at: datetime
    released_at: datetime | None = None


class ReservationListView(BaseModel):
    """Allowlisted reservation fields safe for inventory listing."""

    id: UUID
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    quantity: Decimal
    status: Literal["active", "released"]
    created_at: datetime
    released_at: datetime | None = None


class ReservationReleaseInput(BaseModel):
    idempotency_key: str = Field(min_length=1, max_length=255)

    @field_validator("idempotency_key")
    @classmethod
    def nonblank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("value must not be blank")
        return value


class AvailabilityView(BaseModel):
    owner_party_id: UUID
    variant_id: UUID
    location_id: UUID
    physical: Decimal
    reserved: Decimal
    available: Decimal


class InventoryPartyView(BaseModel):
    id: UUID
    display_name: str


class InventoryLocationView(BaseModel):
    id: UUID
    name: str
