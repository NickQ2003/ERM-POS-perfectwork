"""POS-site cash sessions; intentionally separate from administrative cash."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, Numeric, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class PosCashSession(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "pos_cash_sessions"

    site_id: Mapped[UUID] = mapped_column(ForeignKey("pos_sites.id"), nullable=False)
    status: Mapped[str] = mapped_column(String(10), nullable=False, server_default="open")
    opening_amount: Mapped[Decimal] = mapped_column(Numeric(18, 2), nullable=False)
    opened_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    opened_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"), nullable=False)
    closing_amount: Mapped[Decimal | None] = mapped_column(Numeric(18, 2))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
