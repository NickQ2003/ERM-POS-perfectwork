"""Persistence models for draft orders."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class Order(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "orders"
    __table_args__ = (
        CheckConstraint("channel IN ('pos', 'perfectwork_web', 'supercupos_web')", name="channel"),
        CheckConstraint("status IN ('draft', 'confirmed')", name="confirmation_status"),
    )

    company_id: Mapped[UUID] = mapped_column(
        ForeignKey("companies.id", ondelete="RESTRICT"), nullable=False
    )
    site_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("pos_sites.id", ondelete="RESTRICT"), nullable=True, index=True
    )
    customer_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("customers.id", ondelete="RESTRICT"), nullable=True
    )
    channel: Mapped[str] = mapped_column(String(30), nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="draft")
    created_by: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class OrderItem(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "order_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="positive_quantity"),
        CheckConstraint(
            "(unit_price_snapshot IS NULL AND total_snapshot IS NULL) OR "
            "(unit_price_snapshot IS NOT NULL AND total_snapshot IS NOT NULL AND "
            "unit_price_snapshot >= 0 AND total_snapshot >= 0)",
            name="price_snapshots",
        ),
    )

    order_id: Mapped[UUID] = mapped_column(
        ForeignKey("orders.id", ondelete="CASCADE"), nullable=False
    )
    variant_id: Mapped[UUID] = mapped_column(
        ForeignKey("catalog_variants.id", ondelete="RESTRICT"), nullable=False
    )
    quantity: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    unit_price_snapshot: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    total_snapshot: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    stock_reservation_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("inventory_reservations.id", ondelete="RESTRICT"), unique=True
    )


class OrderPayment(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "order_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="positive_amount"),)

    order_id: Mapped[UUID] = mapped_column(ForeignKey("orders.id"), index=True)
    cash_session_id: Mapped[UUID] = mapped_column(ForeignKey("pos_cash_sessions.id"), index=True)
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(18, 2))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
