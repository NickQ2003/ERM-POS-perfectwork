"""Helpers for minimal, transaction-bound operation audit events."""

from uuid import UUID

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import OperationAuditEvent


async def record_operation(
    session: AsyncSession,
    *,
    action: str,
    actor_id: UUID,
    resource_type: str,
    resource_id: UUID,
    company_id: UUID,
) -> None:
    """Record a resource action inside its caller's transaction."""
    session.add(
        OperationAuditEvent(
            action=action,
            actor_id=actor_id,
            resource_type=resource_type,
            resource_id=resource_id,
            company_id=company_id,
        )
    )
