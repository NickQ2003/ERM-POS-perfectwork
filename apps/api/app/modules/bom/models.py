"""Persistence for immutable BOM versions."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class BomTemplate(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "bom_templates"
    __table_args__ = (UniqueConstraint("variant_id", name="uq_bom_templates_variant"),)

    variant_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_variants.id", ondelete="RESTRICT"), nullable=False
    )
    created_by: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class BomVersion(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "bom_versions"
    __table_args__ = (UniqueConstraint("template_id", "version", name="uq_bom_versions_number"),)

    template_id: Mapped[UUID] = mapped_column(
        ForeignKey("bom_templates.id", ondelete="RESTRICT"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    is_sealed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_by: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class BomComponent(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "bom_components"

    version_id: Mapped[UUID] = mapped_column(
        ForeignKey("bom_versions.id", ondelete="RESTRICT"), nullable=False
    )
    variant_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_variants.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    unit: Mapped[str] = mapped_column(String(30), nullable=False)
