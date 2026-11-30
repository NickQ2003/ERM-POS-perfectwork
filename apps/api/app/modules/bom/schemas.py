"""HTTP contracts for immutable BOM definitions and simulation."""

from __future__ import annotations

from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class BomComponentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    variant_id: UUID
    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)
    unit: str = Field(min_length=1, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")


class BomVersionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    components: list[BomComponentInput] = Field(min_length=1, max_length=200)


class TheoreticalCalculation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantity: Decimal = Field(gt=0, max_digits=18, decimal_places=6)


class BomComponentView(BaseModel):
    variant_id: UUID
    quantity_per_unit: Decimal
    unit: str
    required_quantity: Decimal | None = None


class BomVersionView(BaseModel):
    id: UUID
    template_id: UUID
    version: int
    created_by: UUID
    components: list[BomComponentView]


class BomVersionListItem(BaseModel):
    id: UUID
    template_id: UUID
    version: int
    components: list[BomComponentView]


class BomVersionPage(BaseModel):
    data: list[BomVersionListItem]
    page: int
    page_size: int
    total: int


class BomTemplateView(BaseModel):
    id: UUID
    variant_id: UUID
    created_by: UUID
