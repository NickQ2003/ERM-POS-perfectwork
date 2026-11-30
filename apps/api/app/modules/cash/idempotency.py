"""Transactional idempotency records for cash-session mutations."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import Integer, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class CashIdempotencyRecord(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "cash_idempotency_records"
    __table_args__ = (
        UniqueConstraint("operation", "key", name="uq_cash_idempotency_operation_key"),
    )

    operation: Mapped[str] = mapped_column(String(100), nullable=False)
    key: Mapped[str] = mapped_column(String(255), nullable=False)
    actor_id: Mapped[UUID] = mapped_column(nullable=False)
    request_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    response_status: Mapped[int] = mapped_column(Integer, nullable=False)
    response_body: Mapped[str | None] = mapped_column(Text, nullable=True)


async def claim_key(
    session: AsyncSession,
    *,
    operation: str,
    key: str,
    actor_id: UUID,
    request_hash: str,
) -> bool:
    """Atomically claim key; PostgreSQL waits for a concurrent claimant to finish."""
    statement = (
        insert(CashIdempotencyRecord)
        .values(
            operation=operation,
            key=key,
            actor_id=actor_id,
            request_hash=request_hash,
            response_status=0,
            response_body=None,
        )
        .on_conflict_do_nothing(constraint="uq_cash_idempotency_operation_key")
    )
    result = await session.execute(statement)
    return result.rowcount == 1
