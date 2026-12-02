"""Transaction-scoped locks shared by catalog mutation and reservation flows."""

from __future__ import annotations

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def lock_catalog_rows(session: AsyncSession, ids: set[UUID]) -> None:
    """Lock catalog identities in a stable UUID order."""
    for row_id in sorted(ids, key=str):
        key = f"catalog-row:{row_id}"
        await session.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": key}
        )
