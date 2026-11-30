"""Read-only access to minimal operation audit metadata."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import OperationAuditEvent, User
from app.db.session import get_session
from app.modules.cash.router import require_global_owner

router = APIRouter(prefix="/audit/operations", tags=["operation audit"])


class OperationAuditView(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    action: str
    actor_id: UUID
    resource_type: str
    resource_id: UUID
    company_id: UUID
    occurred_at: datetime


class OperationAuditPage(BaseModel):
    items: list[OperationAuditView]
    total: int
    limit: int
    offset: int


@router.get("", response_model=OperationAuditPage)
async def list_operation_audit(
    action: str | None = Query(default=None, max_length=50),
    company_id: UUID | None = None,
    actor_id: UUID | None = None,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> OperationAuditPage:
    conditions = []
    if action is not None:
        conditions.append(OperationAuditEvent.action == action)
    if company_id is not None:
        conditions.append(OperationAuditEvent.company_id == company_id)
    if actor_id is not None:
        conditions.append(OperationAuditEvent.actor_id == actor_id)

    total = await session.scalar(
        select(func.count()).select_from(OperationAuditEvent).where(*conditions)
    )
    records = await session.scalars(
        select(OperationAuditEvent)
        .where(*conditions)
        .order_by(OperationAuditEvent.occurred_at.desc(), OperationAuditEvent.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return OperationAuditPage(
        items=[OperationAuditView.model_validate(record) for record in records],
        total=total or 0,
        limit=limit,
        offset=offset,
    )
