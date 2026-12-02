"""Catalog persistence models."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    LargeBinary,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class CatalogProduct(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "catalog_products"
    __table_args__ = (
        CheckConstraint(
            "product_type IN ('physical', 'raw_material', 'sellable')",
            name="product_type",
        ),
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    product_type: Mapped[str] = mapped_column(String(20), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CatalogCategory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Global catalog category; product assignment is intentionally unspecified."""

    __tablename__ = "catalog_categories"
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CatalogAttribute(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Global attribute definition without imposing value or assignment semantics."""

    __tablename__ = "catalog_attributes"
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CatalogProductCategory(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Explicit product/category association; duplicate links are prevented by PostgreSQL."""

    __tablename__ = "catalog_product_categories"
    __table_args__ = (
        UniqueConstraint("product_id", "category_id", name="uq_catalog_product_categories_pair"),
    )
    product_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_products.id", ondelete="RESTRICT"), nullable=False
    )
    category_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_categories.id", ondelete="RESTRICT"), nullable=False
    )


class CatalogProductMedia(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Private, re-encoded image bytes for an administrative catalog product."""

    __tablename__ = "catalog_product_media"
    __table_args__ = (
        CheckConstraint("octet_length(data) <= 5242880", name="size"),
        CheckConstraint("content_type IN ('image/jpeg', 'image/png')", name="content_type"),
        Index("ix_catalog_product_media_product_created", "product_id", "created_at"),
    )
    product_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_products.id", ondelete="RESTRICT"), nullable=False
    )
    content_type: Mapped[str] = mapped_column(String(20), nullable=False)
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class CatalogVariant(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "catalog_variants"
    __table_args__ = (UniqueConstraint("sku", name="uq_catalog_variants_sku"),)
    product_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_products.id", ondelete="RESTRICT"), nullable=False
    )
    sku: Mapped[str] = mapped_column(String(100), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ChannelProduct(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "channel_products"
    __table_args__ = (
        UniqueConstraint(
            "variant_id",
            "company_id",
            "channel",
            name="uq_channel_products_variant_company_channel",
        ),
        CheckConstraint("channel IN ('pos', 'perfectwork_web', 'supercupos_web')", name="channel"),
    )
    variant_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_variants.id", ondelete="RESTRICT"), nullable=False
    )
    company_id: Mapped[UUID] = mapped_column(
        ForeignKey("companies.id", ondelete="RESTRICT"), nullable=False
    )
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    is_published: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class ChannelPrice(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "channel_prices"
    __table_args__ = (
        CheckConstraint("amount >= 0", name="ck_channel_prices_nonnegative"),
        CheckConstraint("channel IN ('pos', 'perfectwork_web', 'supercupos_web')", name="channel"),
        CheckConstraint(
            "valid_to IS NULL OR valid_to > valid_from", name="ck_channel_prices_validity"
        ),
    )
    variant_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_variants.id", ondelete="RESTRICT"), nullable=False
    )
    company_id: Mapped[UUID] = mapped_column(
        ForeignKey("companies.id", ondelete="RESTRICT"), nullable=False
    )
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False, default="COP")
    valid_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    valid_to: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    changed_by: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
