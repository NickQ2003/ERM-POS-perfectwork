"""Compose existing workflow versions into an ordered product pipeline."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StrictBool, TypeAdapter, model_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.db.session import get_session
from app.modules.catalog.models import CatalogProduct, CatalogVariant
from app.modules.workflows.models import (
    ProductPipelineProcess,
    ProductPipelineVersion,
    WorkflowTemplate,
    WorkflowVersion,
)
from app.modules.workflows.router import require_global_owner
from app.modules.workflows.schemas import WorkflowStepInput

router = APIRouter(
    prefix="/catalog/products/{product_id}/production-pipeline", tags=["production configuration"]
)


class ProcessInput(BaseModel):
    model_config = {"extra": "forbid"}

    workflow_version_id: UUID
    enabled: StrictBool = True
    step_overrides: dict[str, StrictBool] = Field(default_factory=dict, max_length=100)


class PipelineInput(BaseModel):
    model_config = {"extra": "forbid"}

    workflow_version_ids: list[UUID] | None = Field(None, min_length=1, max_length=20)
    processes: list[ProcessInput] | None = Field(None, min_length=1, max_length=20)

    @model_validator(mode="after")
    def require_one_format(self) -> "PipelineInput":
        if (self.processes is None) == (self.workflow_version_ids is None):
            raise ValueError("Send processes or workflow_version_ids, but not both")
        return self

    def selections(self) -> list[ProcessInput]:
        if self.processes is not None:
            return self.processes
        return [
            ProcessInput(workflow_version_id=value) for value in self.workflow_version_ids or []
        ]


class PipelineStepView(WorkflowStepInput):
    enabled: bool


class PipelineProcessView(BaseModel):
    template_id: UUID
    workflow_version_id: UUID
    name: str
    version: int
    enabled: bool
    steps: list[PipelineStepView]


class PipelineView(BaseModel):
    version: int
    inherited: bool = False
    processes: list[PipelineProcessView]


_steps = TypeAdapter(list[WorkflowStepInput])


def _view_process(
    workflow: WorkflowVersion, name: str, enabled: bool, overrides: dict[str, bool]
) -> PipelineProcessView:
    steps = _steps.validate_python(workflow.definition.get("steps", []))
    if overrides.keys() - {step.key for step in steps}:
        raise HTTPException(422, "Step overrides must belong to the selected process version")
    return PipelineProcessView(
        template_id=workflow.template_id,
        workflow_version_id=workflow.id,
        name=name,
        version=workflow.version,
        enabled=enabled,
        steps=[
            PipelineStepView(
                **step.model_dump(), enabled=overrides.get(step.key, step.enabled_by_default)
            )
            for step in steps
        ],
    )


async def _require_variant(
    session: AsyncSession, product_id: UUID, variant_id: UUID | None
) -> None:
    if variant_id is None:
        return
    variant = await session.scalar(
        select(CatalogVariant.id).where(
            CatalogVariant.id == variant_id,
            CatalogVariant.product_id == product_id,
            CatalogVariant.deleted_at.is_(None),
        )
    )
    if variant is None:
        raise HTTPException(404, "Catalog variant not found for this product")


async def _load_version(
    session: AsyncSession, product_id: UUID, variant_id: UUID | None, version: int | None
) -> ProductPipelineVersion | None:
    query = select(ProductPipelineVersion).where(
        ProductPipelineVersion.product_id == product_id,
        ProductPipelineVersion.variant_id == variant_id,
    )
    if version is not None:
        query = query.where(ProductPipelineVersion.version == version)
    rows = await session.scalars(query.order_by(ProductPipelineVersion.version.desc()).limit(1))
    return rows.first()


@router.get("", response_model=PipelineView | None)
async def read_pipeline(
    product_id: UUID,
    version: int | None = Query(None, ge=1),
    variant_id: UUID | None = None,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> PipelineView | None:
    product = await session.get(CatalogProduct, product_id)
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Catalog product not found")
    await _require_variant(session, product_id, variant_id)
    pipeline = await _load_version(session, product_id, variant_id, version)
    if pipeline is None and variant_id is not None and version is None:
        pipeline = await _load_version(session, product_id, None, None)
    if pipeline is None:
        if version is not None:
            raise HTTPException(404, "Pipeline version not found")
        return None
    rows = await session.execute(
        select(ProductPipelineProcess, WorkflowVersion, WorkflowTemplate.name)
        .join(WorkflowVersion, ProductPipelineProcess.workflow_version_id == WorkflowVersion.id)
        .join(WorkflowTemplate, WorkflowVersion.template_id == WorkflowTemplate.id)
        .where(ProductPipelineProcess.pipeline_version_id == pipeline.id)
        .order_by(ProductPipelineProcess.position)
    )
    return PipelineView(
        version=pipeline.version,
        inherited=variant_id is not None and pipeline.variant_id is None,
        processes=[
            _view_process(workflow, name, process.enabled, process.step_overrides)
            for process, workflow, name in rows
        ],
    )


@router.post("", response_model=PipelineView, status_code=201)
async def create_pipeline(
    product_id: UUID,
    payload: PipelineInput,
    variant_id: UUID | None = None,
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
    await _require_variant(session, product_id, variant_id)
    selections = payload.selections()
    version_ids = [selection.workflow_version_id for selection in selections]
    rows = (
        await session.execute(
            select(WorkflowVersion, WorkflowTemplate.name)
            .join(WorkflowTemplate, WorkflowVersion.template_id == WorkflowTemplate.id)
            .where(WorkflowVersion.id.in_(version_ids))
        )
    ).all()
    if len(rows) != len(version_ids) or len({workflow.template_id for workflow, _ in rows}) != len(
        rows
    ):
        raise HTTPException(422, "Select an existing version of each distinct process")
    versions = {workflow.id: (workflow, name) for workflow, name in rows}
    latest = await session.scalar(
        select(func.max(ProductPipelineVersion.version)).where(
            ProductPipelineVersion.product_id == product.id,
            ProductPipelineVersion.variant_id == variant_id,
        )
    )
    pipeline = ProductPipelineVersion(
        product_id=product.id, variant_id=variant_id, version=(latest or 0) + 1, created_by=actor.id
    )
    session.add(pipeline)
    await session.flush()
    processes = []
    for index, selection in enumerate(selections):
        workflow, name = versions[selection.workflow_version_id]
        processes.append(_view_process(workflow, name, selection.enabled, selection.step_overrides))
        session.add(
            ProductPipelineProcess(
                pipeline_version_id=pipeline.id,
                position=index,
                workflow_version_id=workflow.id,
                enabled=selection.enabled,
                step_overrides=selection.step_overrides,
            )
        )
    await session.commit()
    return PipelineView(version=pipeline.version, processes=processes)
