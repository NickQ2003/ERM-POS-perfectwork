"""API for declared company cash-session opening and closing."""

from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Company, Role, User, UserRole
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.cash.idempotency import CashIdempotencyRecord, claim_key
from app.modules.cash.models import CashSession
from app.modules.identity.permissions import has_permission
from app.modules.identity.router import current_user

router = APIRouter(prefix="/cash/sessions", tags=["cash sessions"])


async def require_global_owner(
    user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> User:
    assignment = await session.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == user.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            Role.name == "owner",
            Role.is_system.is_(True),
        )
    )
    if assignment is None:
        raise HTTPException(403, "Global owner access required")
    return user


class CashSessionOpen(BaseModel):
    company_id: UUID
    opening_amount: Decimal = Field(max_digits=18, decimal_places=2)


class CashSessionClose(BaseModel):
    closing_amount: Decimal = Field(max_digits=18, decimal_places=2)


class CashSessionView(BaseModel):
    id: UUID
    company_id: UUID
    status: str
    opening_amount: Decimal
    opened_at: datetime
    opened_by: UUID
    closing_amount: Decimal | None
    closed_at: datetime | None
    closed_by: UUID | None


class CashSessionPage(BaseModel):
    items: list[CashSessionView]
    total: int
    limit: int
    offset: int


def _view(record: CashSession) -> CashSessionView:
    return CashSessionView(
        id=record.id,
        company_id=record.company_id,
        status=record.status,
        opening_amount=record.opening_amount,
        opened_at=record.opened_at,
        opened_by=record.opened_by,
        closing_amount=record.closing_amount,
        closed_at=record.closed_at,
        closed_by=record.closed_by,
    )


def _request_hash(payload: BaseModel) -> str:
    canonical = json.dumps(payload.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


async def _claim_or_replay(
    session: AsyncSession, *, operation: str, key: str, actor: User, payload: BaseModel
) -> Response | None:
    digest = _request_hash(payload)
    if await claim_key(
        session, operation=operation, key=key, actor_id=actor.id, request_hash=digest
    ):
        return None
    record = await session.scalar(
        select(CashIdempotencyRecord).where(
            CashIdempotencyRecord.operation == operation, CashIdempotencyRecord.key == key
        )
    )
    if record is None:
        raise HTTPException(409, "Idempotent request is still in progress")
    if record.actor_id != actor.id or record.request_hash != digest:
        raise HTTPException(409, "Idempotency key conflicts with a different request")
    return Response(
        content=record.response_body,
        status_code=record.response_status,
        media_type="application/json",
    )


@router.get("", response_model=CashSessionPage)
async def list_cash_sessions(
    company_id: UUID,
    status: str | None = Query(default=None, pattern="^(open|closed)$"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    actor: User = Depends(current_user),
    session: AsyncSession = Depends(get_session),
) -> CashSessionPage:
    if not await has_permission(session, actor, "cash", "read", "company", str(company_id)):
        raise HTTPException(403, "Permission denied")
    conditions = [CashSession.company_id == company_id]
    if status is not None:
        conditions.append(CashSession.status == status)
    total = await session.scalar(select(func.count()).select_from(CashSession).where(*conditions))
    records = await session.scalars(
        select(CashSession)
        .where(*conditions)
        .order_by(CashSession.opened_at.desc(), CashSession.id.desc())
        .limit(limit)
        .offset(offset)
    )
    return CashSessionPage(
        items=[_view(record) for record in records],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=CashSessionView, status_code=201)
async def open_cash_session(
    payload: CashSessionOpen,
    response: Response,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=255),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> CashSessionView:
    replay = await _claim_or_replay(
        session, operation="open", key=idempotency_key, actor=actor, payload=payload
    )
    if replay is not None:
        return replay  # type: ignore[return-value]
    # Serialize the absent-row case by locking the stable company row.
    company = await session.scalar(
        select(Company).where(Company.id == payload.company_id).with_for_update()
    )
    if company is None:
        raise HTTPException(404, "Company not found")
    existing = await session.scalar(
        select(CashSession.id).where(
            CashSession.company_id == company.id, CashSession.status == "open"
        )
    )
    if existing is not None:
        raise HTTPException(409, "Company already has an open cash session")
    record = CashSession(
        company_id=company.id, opening_amount=payload.opening_amount, opened_by=actor.id
    )
    session.add(record)
    await session.flush()
    await record_operation(
        session,
        action="cash_session.opened",
        actor_id=actor.id,
        resource_type="cash_session",
        resource_id=record.id,
        company_id=record.company_id,
    )
    idempotency = await session.scalar(
        select(CashIdempotencyRecord).where(
            CashIdempotencyRecord.operation == "open", CashIdempotencyRecord.key == idempotency_key
        )
    )
    assert idempotency is not None
    idempotency.response_status = 201
    idempotency.response_body = json.dumps(
        _view(record).model_dump(mode="json"), separators=(",", ":"), ensure_ascii=False
    )
    response.status_code = 201
    return _view(record)


@router.post("/{session_id}/close", response_model=CashSessionView)
async def close_cash_session(
    session_id: UUID,
    payload: CashSessionClose,
    response: Response,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=255),
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> CashSessionView:
    replay = await _claim_or_replay(
        session,
        operation=f"close:{session_id}",
        key=idempotency_key,
        actor=actor,
        payload=payload,
    )
    if replay is not None:
        return replay  # type: ignore[return-value]
    record = await session.scalar(
        select(CashSession).where(CashSession.id == session_id).with_for_update()
    )
    if record is None:
        raise HTTPException(404, "Cash session not found")
    if record.status != "open":
        raise HTTPException(409, "Cash session is already closed")
    record.status = "closed"
    record.closing_amount = payload.closing_amount
    record.closed_at = datetime.now(UTC)
    record.closed_by = actor.id
    await session.flush()
    await record_operation(
        session,
        action="cash_session.closed",
        actor_id=actor.id,
        resource_type="cash_session",
        resource_id=record.id,
        company_id=record.company_id,
    )
    idempotency = await session.scalar(
        select(CashIdempotencyRecord).where(
            CashIdempotencyRecord.operation == f"close:{session_id}",
            CashIdempotencyRecord.key == idempotency_key,
        )
    )
    assert idempotency is not None
    idempotency.response_status = 200
    idempotency.response_body = json.dumps(
        _view(record).model_dump(mode="json"), separators=(",", ":"), ensure_ascii=False
    )
    return _view(record)
