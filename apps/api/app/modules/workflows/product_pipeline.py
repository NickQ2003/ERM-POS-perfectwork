"""Compose existing workflow versions into an ordered product pipeline."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.db.session import get_session
from app.modules.catalog.models import CatalogProduct
from app.modules.workflows.models import (
    ProductPipelineProcess,
    ProductPipelineVersion,
    WorkflowTemplate,
    WorkflowVersion,
)
from app.modules.workflows.router import require_global_owner

router = APIRouter(
    prefix="/catalog/products/{product_id}/production-pipeline", tags=["production configuration"]
)


class PipelineInput(BaseModel):
    model_config = {"extra": "forbid"}
    workflow_version_ids: list[UUID] = Field(min_length=1, max_length=20)


class PipelineProcessView(BaseModel):
    template_id: UUID
    workflow_version_id: UUID
    name: str
    version: int


class PipelineView(BaseModel):
    version: int
    processes: list[PipelineProcessView]


@router.get("", response_model=PipelineView | None)
async def read_pipeline(
    product_id: UUID,
    version: int | None = Query(None, ge=1),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> PipelineView | None:
    product = await session.get(CatalogProduct, product_id)
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Catalog product not found")
    query = select(ProductPipelineVersion).where(ProductPipelineVersion.product_id == product_id)
    if version is not None:
        query = query.where(ProductPipelineVersion.version == version)
    pipeline = await session.scalar(query.order_by(ProductPipelineVersion.version.desc()).limit(1))
    if pipeline is None:
        if version is not None:
            raise HTTPException(404, "Pipeline version not found")
        return None
    rows = await session.execute(
        select(
            WorkflowVersion.template_id,
            WorkflowVersion.id,
            WorkflowTemplate.name,
            WorkflowVersion.version,
        )
        .join(
            ProductPipelineProcess, ProductPipelineProcess.workflow_version_id == WorkflowVersion.id
        )
        .join(WorkflowTemplate, WorkflowVersion.template_id == WorkflowTemplate.id)
        .where(ProductPipelineProcess.pipeline_version_id == pipeline.id)
        .order_by(ProductPipelineProcess.position)
    )
    return PipelineView(
        version=pipeline.version,
        processes=[
            PipelineProcessView(
                template_id=template_id, workflow_version_id=workflow_id, name=name, version=number
            )
            for template_id, workflow_id, name, number in rows
        ],
    )


@router.post("", response_model=PipelineView, status_code=201)
async def create_pipeline(
    product_id: UUID,
    payload: PipelineInput,
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> PipelineView:
    product = await session.scalar(
        select(CatalogProduct)
        .where(CatalogProduct.id == product_id, CatalogProduct.deleted_at.is_(None))
        .with_for_update()
    )
    if product is None:
        raise HTTPException(404, "Catalog product not found")
    rows = (
        await session.execute(
            select(WorkflowVersion, WorkflowTemplate.name)
            .join(WorkflowTemplate, WorkflowVersion.template_id == WorkflowTemplate.id)
            .where(WorkflowVersion.id.in_(payload.workflow_version_ids))
        )
    ).all()
    if len(rows) != len(payload.workflow_version_ids) or len(
        {workflow.template_id for workflow, _ in rows}
    ) != len(rows):
        raise HTTPException(422, "Select an existing version of each distinct process")
    versions = {workflow.id: (workflow, name) for workflow, name in rows}
    latest = await session.scalar(
        select(func.max(ProductPipelineVersion.version)).where(
            ProductPipelineVersion.product_id == product.id
        )
    )
    pipeline = ProductPipelineVersion(
        product_id=product.id, version=(latest or 0) + 1, created_by=actor.id
    )
    session.add(pipeline)
    await session.flush()
    processes = []
    for index, version_id in enumerate(payload.workflow_version_ids):
        workflow, name = versions[version_id]
        session.add(
            ProductPipelineProcess(
                pipeline_version_id=pipeline.id, position=index, workflow_version_id=version_id
            )
        )
        processes.append(
            PipelineProcessView(
                template_id=workflow.template_id,
                workflow_version_id=version_id,
                name=name,
                version=workflow.version,
            )
        )
    await session.flush()
    return PipelineView(version=pipeline.version, processes=processes)
