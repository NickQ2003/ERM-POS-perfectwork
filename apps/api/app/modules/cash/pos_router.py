"""Declarative POS cash operations scoped solely by the authenticated POS site."""

import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import PosAssignment, PosSession, PosSite
from app.db.session import get_session
from app.modules.audit import record_operation
from app.modules.cash.idempotency import CashIdempotencyRecord, claim_key
from app.modules.cash.pos_models import PosCashSession
from app.modules.orders.models import OrderPayment
from app.modules.pos.router import current_pos

router = APIRouter(prefix="/pos/cash/sessions", tags=["pos cash"])
ALLOWED_PROFILES = {"cajero", "supervisor"}
PosAuth = tuple[PosSession, PosSite, PosAssignment]


class Amount(BaseModel):
    opening_amount: Decimal = Field(max_digits=18, decimal_places=2, ge=0)


class CloseAmount(BaseModel):
    closing_amount: Decimal = Field(max_digits=18, decimal_places=2, ge=0)


def _authorized(
    auth: PosAuth,
) -> PosAuth:
    if auth[2].profile not in ALLOWED_PROFILES:
        raise HTTPException(403, "POS cash access denied")
    return auth


def _view(record: PosCashSession) -> dict[str, object]:
    return {
        "id": str(record.id),
        "site_id": str(record.site_id),
        "status": record.status,
        "opening_amount": format(record.opening_amount, "f"),
        "opened_at": record.opened_at,
        "opened_by": str(record.opened_by),
        "closing_amount": format(record.closing_amount, "f")
        if record.closing_amount is not None
        else None,
        "closed_at": record.closed_at,
        "closed_by": str(record.closed_by) if record.closed_by else None,
    }


@router.get("")
async def current_cash(
    request: Request,
    auth: PosAuth = Depends(current_pos),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    _, site, _ = _authorized(auth)
    _enabled(request)
    conditions = [PosCashSession.site_id == site.id]
    total = await session.scalar(
        select(func.count()).select_from(PosCashSession).where(*conditions)
    )
    records = (
        await session.scalars(
            select(PosCashSession)
            .where(*conditions)
            .order_by(PosCashSession.opened_at.desc(), PosCashSession.id.desc())
            .limit(limit)
            .offset(offset)
        )
    ).all()
    items = [_view(record) for record in records]
    if request.app.state.settings.pos_stock_checkout_enabled and records:
        amounts = await session.execute(
            select(OrderPayment.cash_session_id, func.sum(OrderPayment.amount))
            .where(OrderPayment.cash_session_id.in_([record.id for record in records]))
            .group_by(OrderPayment.cash_session_id)
        )
        payments = dict(amounts.tuples().all())
        for record, item in zip(records, items, strict=True):
            sales = payments.get(record.id, Decimal("0.00"))
            expected = record.opening_amount + sales
            item["sales_cash_amount"] = format(sales, "f")
            item["expected_cash_amount"] = format(expected, "f")
            item["closing_difference"] = (
                format(record.closing_amount - expected, "f")
                if record.closing_amount is not None
                else None
            )
    return {
        "items": items,
        "total": total or 0,
        "limit": limit,
        "offset": offset,
    }


def _enabled(request: Request) -> None:
    if not request.app.state.settings.pos_cash_enabled:
        raise HTTPException(503, "POS cash pilot is disabled")


async def _claim(
    session: AsyncSession, operation: str, key: str, actor_id: UUID, payload: BaseModel
) -> Response | None:
    digest = hashlib.sha256(
        json.dumps(payload.model_dump(mode="json"), sort_keys=True, separators=(",", ":")).encode()
    ).hexdigest()
    if await claim_key(
        session, operation=operation, key=key, actor_id=actor_id, request_hash=digest
    ):
        return None
    record = await session.scalar(
        select(CashIdempotencyRecord).where(
            CashIdempotencyRecord.operation == operation, CashIdempotencyRecord.key == key
        )
    )
    if record is None:
        raise HTTPException(409, "Idempotent request is still in progress")
    if record.actor_id != actor_id or record.request_hash != digest:
        raise HTTPException(409, "Idempotency key conflicts with a different request")
    return Response(
        content=record.response_body,
        status_code=record.response_status,
        media_type="application/json",
    )


async def _save_replay(
    session: AsyncSession, operation: str, key: str, body: str, status: int
) -> None:
    record = await session.scalar(
        select(CashIdempotencyRecord).where(
            CashIdempotencyRecord.operation == operation, CashIdempotencyRecord.key == key
        )
    )
    assert record is not None
    record.response_status = status
    record.response_body = body


@router.post("", status_code=201)
async def open_cash(
    payload: Amount,
    request: Request,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=255),
    auth: PosAuth = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> Any:
    pos_session, site, _ = _authorized(auth)
    _enabled(request)
    operation = f"pos_open:{site.id}"
    actor_id = cast(UUID, pos_session.user_id)
    company_id = cast(UUID, site.company_id)
    replay = await _claim(session, operation, idempotency_key, actor_id, payload)
    if replay:
        return replay
    # Stable lock serializes concurrent opens, including the absent-row case.
    await session.scalar(select(PosSite).where(PosSite.id == site.id).with_for_update())
    existing = await session.scalar(
        select(PosCashSession).where(
            PosCashSession.site_id == site.id, PosCashSession.status == "open"
        )
    )
    if existing:
        raise HTTPException(409, "Site already has an open POS cash session")
    record = PosCashSession(
        site_id=site.id, opening_amount=payload.opening_amount, opened_by=actor_id
    )
    session.add(record)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise HTTPException(409, "Site already has an open POS cash session") from exc
    await record_operation(
        session,
        action="pos_cash_session.opened",
        actor_id=actor_id,
        resource_type="pos_cash_session",
        resource_id=record.id,
        company_id=company_id,
    )
    result = JSONResponse(content=jsonable_encoder(_view(record)), status_code=201)
    await _save_replay(session, operation, idempotency_key, bytes(result.body).decode(), 201)
    return result


@router.post("/{session_id}/close")
async def close_cash(
    session_id: UUID,
    payload: CloseAmount,
    request: Request,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=255),
    auth: PosAuth = Depends(current_pos),
    session: AsyncSession = Depends(get_session),
) -> Any:
    pos_session, site, _ = _authorized(auth)
    _enabled(request)
    operation = f"pos_close:{site.id}:{session_id}"
    actor_id = cast(UUID, pos_session.user_id)
    company_id = cast(UUID, site.company_id)
    replay = await _claim(session, operation, idempotency_key, actor_id, payload)
    if replay:
        return replay
    record = await session.scalar(
        select(PosCashSession)
        .where(PosCashSession.id == session_id, PosCashSession.site_id == site.id)
        .with_for_update()
    )
    if record is None:
        raise HTTPException(404, "POS cash session not found")
    if record.status != "open":
        raise HTTPException(409, "POS cash session is already closed")
    record.status, record.closing_amount = "closed", payload.closing_amount
    record.closed_at, record.closed_by = datetime.now(UTC), actor_id
    await session.flush()
    await record_operation(
        session,
        action="pos_cash_session.closed",
        actor_id=actor_id,
        resource_type="pos_cash_session",
        resource_id=record.id,
        company_id=company_id,
    )
    result = JSONResponse(content=jsonable_encoder(_view(record)), status_code=200)
    await _save_replay(session, operation, idempotency_key, bytes(result.body).decode(), 200)
    return result
