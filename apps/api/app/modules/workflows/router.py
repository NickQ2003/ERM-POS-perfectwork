"""Create and inspect workflow definitions; this module never executes them."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Role, User, UserRole
from app.db.session import get_session
from app.modules.identity.router import current_user
from app.modules.workflows.models import WorkflowTemplate, WorkflowVersion
from app.modules.workflows.schemas import WorkflowTemplateCreate, WorkflowVersionCreate

router = APIRouter(prefix="/workflow-templates", tags=["workflow-templates"])


async def require_global_owner(
    user: User = Depends(current_user), session: AsyncSession = Depends(get_session)
) -> User:
    owner = await session.scalar(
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
    if owner is None:
        raise HTTPException(403, "Global owner access required")
    return user


class TemplateView(BaseModel):
    id: UUID
    name: str
    description: str | None
    owner_user_id: UUID
    created_at: datetime


class VersionView(BaseModel):
    id: UUID
    template_id: UUID
    version: int
    definition: dict[str, object]
    created_by: UUID
    created_at: datetime


@router.post("", response_model=TemplateView, status_code=201)
async def create_template(
    payload: WorkflowTemplateCreate,
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> WorkflowTemplate:
    template = WorkflowTemplate(
        name=payload.name, description=payload.description, owner_user_id=actor.id
    )
    session.add(template)
    await session.commit()
    return template


@router.get("", response_model=list[TemplateView])
async def list_templates(
    _: User = Depends(require_global_owner), session: AsyncSession = Depends(get_session)
) -> list[WorkflowTemplate]:
    templates = await session.scalars(select(WorkflowTemplate).order_by(WorkflowTemplate.name))
    return list(templates.all())


@router.get("/{template_id}", response_model=TemplateView)
async def get_template(
    template_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> WorkflowTemplate:
    template = await session.get(WorkflowTemplate, template_id)
    if template is None:
        raise HTTPException(404, "Workflow template not found")
    return template


@router.post("/{template_id}/versions", response_model=VersionView, status_code=201)
async def create_version(
    template_id: UUID,
    payload: WorkflowVersionCreate,
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> WorkflowVersion:
    template = await session.scalar(
        select(WorkflowTemplate).where(WorkflowTemplate.id == template_id).with_for_update()
    )
    if template is None:
        raise HTTPException(404, "Workflow template not found")
    latest = await session.scalar(
        select(func.max(WorkflowVersion.version)).where(WorkflowVersion.template_id == template_id)
    )
    version = WorkflowVersion(
        template_id=template_id,
        version=(latest or 0) + 1,
        definition=payload.model_dump(mode="json"),
        created_by=actor.id,
    )
    session.add(version)
    await session.commit()
    return version


@router.get("/{template_id}/versions", response_model=list[VersionView])
async def list_versions(
    template_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> list[WorkflowVersion]:
    if await session.get(WorkflowTemplate, template_id) is None:
        raise HTTPException(404, "Workflow template not found")
    return list(
        (
            await session.scalars(
                select(WorkflowVersion)
                .where(WorkflowVersion.template_id == template_id)
                .order_by(WorkflowVersion.version)
            )
        ).all()
    )


@router.get("/{template_id}/versions/{version_number}", response_model=VersionView)
async def get_version(
    template_id: UUID,
    version_number: int,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> WorkflowVersion:
    version = await session.scalar(
        select(WorkflowVersion).where(
            WorkflowVersion.template_id == template_id,
            WorkflowVersion.version == version_number,
        )
    )
    if version is None:
        raise HTTPException(404, "Workflow version not found")
    return version
