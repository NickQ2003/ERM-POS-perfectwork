"""Owner-only CRUD for the global customer directory."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Role, User, UserRole
from app.db.session import get_session
from app.modules.customers.models import Customer, CustomerAuditEvent
from app.modules.identity.router import current_user

router = APIRouter(prefix="/customers", tags=["customers"])


async def require_global_system_owner(
    actor: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> User:
    assignment = await session.scalar(
        select(UserRole.id)
        .join(Role, Role.id == UserRole.role_id)
        .where(
            UserRole.user_id == actor.id,
            UserRole.scope_type == "global",
            UserRole.scope_id.is_(None),
            Role.name == "owner",
            Role.is_system.is_(True),
        )
    )
    if assignment is None:
        raise HTTPException(403, "Global system owner access required")
    return actor


class CustomerCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=200)


class CustomerUpdate(CustomerCreate):
    pass


class CustomerView(BaseModel):
    id: str
    name: str
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None


def _view(customer: Customer) -> CustomerView:
    return CustomerView(
        id=str(customer.id),
        name=customer.name,
        created_at=customer.created_at,
        updated_at=customer.updated_at,
        deleted_at=customer.deleted_at,
    )


def _audit(session: AsyncSession, action: str, customer: Customer, actor: User) -> None:
    session.add(
        CustomerAuditEvent(
            id=uuid4(),
            action=action,
            actor_id=actor.id,
            customer_id=customer.id,
            occurred_at=datetime.now(UTC),
        )
    )


@router.post("", response_model=CustomerView, status_code=201)
async def create_customer(
    payload: CustomerCreate,
    actor: User = Depends(require_global_system_owner),
    session: AsyncSession = Depends(get_session),
) -> CustomerView:
    customer = Customer(name=payload.name)
    session.add(customer)
    await session.flush()
    _audit(session, "created", customer, actor)
    await session.flush()
    await session.commit()
    await session.refresh(customer)
    return _view(customer)


@router.get("")
async def list_customers(
    search: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: User = Depends(require_global_system_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    filters = [Customer.deleted_at.is_(None)]
    if search and search.strip():
        filters.append(Customer.name.ilike(f"%{search.strip()}%"))
    total = await session.scalar(select(func.count()).select_from(Customer).where(*filters))
    customers = (
        await session.scalars(
            select(Customer)
            .where(*filters)
            .order_by(Customer.name, Customer.id)
            .limit(limit)
            .offset(offset)
        )
    ).all()
    return {
        "items": [_view(item) for item in customers],
        "total": total or 0,
        "limit": limit,
        "offset": offset,
    }


@router.get("/{customer_id}", response_model=CustomerView)
async def get_customer(
    customer_id: UUID,
    _: User = Depends(require_global_system_owner),
    session: AsyncSession = Depends(get_session),
) -> CustomerView:
    customer = await session.scalar(
        select(Customer).where(Customer.id == customer_id, Customer.deleted_at.is_(None))
    )
    if customer is None:
        raise HTTPException(404, "Customer not found")
    return _view(customer)


@router.patch("/{customer_id}", response_model=CustomerView)
async def update_customer(
    customer_id: UUID,
    payload: CustomerUpdate,
    actor: User = Depends(require_global_system_owner),
    session: AsyncSession = Depends(get_session),
) -> CustomerView:
    customer = await session.scalar(
        select(Customer)
        .where(Customer.id == customer_id, Customer.deleted_at.is_(None))
        .with_for_update()
    )
    if customer is None:
        raise HTTPException(404, "Customer not found")
    customer.name = payload.name
    await session.flush()
    _audit(session, "updated", customer, actor)
    await session.flush()
    await session.commit()
    await session.refresh(customer)
    return _view(customer)


@router.delete("/{customer_id}", status_code=204)
async def delete_customer(
    customer_id: UUID,
    actor: User = Depends(require_global_system_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    customer = await session.scalar(
        select(Customer)
        .where(Customer.id == customer_id, Customer.deleted_at.is_(None))
        .with_for_update()
    )
    if customer is None:
        raise HTTPException(404, "Customer not found")
    customer.deleted_at = datetime.now(UTC)
    await session.flush()
    _audit(session, "deleted", customer, actor)
    await session.flush()
    await session.commit()
    return Response(status_code=204)
