"""Explicit POS site-to-stock scope."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PosSiteStockScope(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "pos_site_stock_scopes"
    __table_args__ = (UniqueConstraint("site_id", name="uq_pos_site_stock_scopes_site"),)

    site_id: Mapped[UUID] = mapped_column(
        ForeignKey("pos_sites.id", ondelete="RESTRICT"), nullable=False
    )
    owner_party_id: Mapped[UUID] = mapped_column(
        ForeignKey("parties.id", ondelete="RESTRICT"), nullable=False
    )
    location_id: Mapped[UUID] = mapped_column(
        ForeignKey("locations.id", ondelete="RESTRICT"), nullable=False
    )
