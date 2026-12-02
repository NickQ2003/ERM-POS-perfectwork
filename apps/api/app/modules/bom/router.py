"""Owner-managed immutable BOM definitions and side-effect-free simulation."""

from __future__ import annotations

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import User
from app.db.session import get_session
from app.modules.bom.models import BomComponent, BomTemplate, BomVersion
from app.modules.bom.schemas import (
    BomComponentView,
    BomTemplateView,
    BomVersionCreate,
    BomVersionListItem,
    BomVersionPage,
    BomVersionView,
    TheoreticalCalculation,
)
from app.modules.catalog.locks import lock_catalog_rows
from app.modules.catalog.models import CatalogVariant
from app.modules.workflows.router import require_global_owner

router = APIRouter(prefix="/bom", tags=["bill-of-materials"])


@router.get("/variants/{variant_id}/versions", response_model=BomVersionPage)
async def list_bom_versions(
    variant_id: UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> BomVersionPage:
    if await session.get(CatalogVariant, variant_id) is None:
        raise HTTPException(404, "Catalog variant not found")
    template_id = await session.scalar(
        select(BomTemplate.id).where(BomTemplate.variant_id == variant_id)
    )
    if template_id is None:
        return BomVersionPage(data=[], page=page, page_size=page_size, total=0)

    base_query = select(BomVersion).where(
        BomVersion.template_id == template_id, BomVersion.is_sealed.is_(True)
    )
    total = await session.scalar(select(func.count()).select_from(base_query.subquery())) or 0
    versions = (
        await session.scalars(
            base_query.order_by(BomVersion.version.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    version_ids = [version.id for version in versions]
    components = (
        (
            await session.scalars(
                select(BomComponent)
                .where(BomComponent.version_id.in_(version_ids))
                .order_by(BomComponent.id)
            )
        ).all()
        if version_ids
        else []
    )
    components_by_version: dict[UUID, list[BomComponentView]] = {
        version_id: [] for version_id in version_ids
    }
    for component in components:
        components_by_version[component.version_id].append(
            BomComponentView(
                variant_id=component.variant_id,
                quantity_per_unit=component.quantity,
                unit=component.unit,
            )
        )
    return BomVersionPage(
        data=[
            BomVersionListItem(
                id=version.id,
                template_id=version.template_id,
                version=version.version,
                components=components_by_version[version.id],
            )
            for version in versions
        ],
        page=page,
        page_size=page_size,
        total=total,
    )


@router.post("/variants/{variant_id}/versions", response_model=BomVersionView, status_code=201)
async def create_bom_version(
    variant_id: UUID,
    payload: BomVersionCreate,
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> BomVersionView:
    # Match confirm-stock's catalog-row lock before checking/inserting the template.
    await lock_catalog_rows(session, {variant_id})
    if await session.get(CatalogVariant, variant_id) is None:
        raise HTTPException(404, "Catalog variant not found")
    component_ids = {item.variant_id for item in payload.components}
    existing = set(
        (
            await session.scalars(
                select(CatalogVariant.id).where(CatalogVariant.id.in_(component_ids))
            )
        ).all()
    )
    if existing != component_ids:
        raise HTTPException(422, "A component variant does not exist")

    template = await session.scalar(
        select(BomTemplate).where(BomTemplate.variant_id == variant_id).with_for_update()
    )
    if template is None:
        template = BomTemplate(variant_id=variant_id, created_by=actor.id)
        session.add(template)
        await session.flush()
    latest = await session.scalar(
        select(func.max(BomVersion.version)).where(BomVersion.template_id == template.id)
    )
    version = BomVersion(
        template_id=template.id, version=(latest or 0) + 1, created_by=actor.id, is_sealed=False
    )
    session.add(version)
    await session.flush()
    components = [
        BomComponent(
            version_id=version.id,
            variant_id=item.variant_id,
            quantity=item.quantity,
            unit=item.unit,
        )
        for item in payload.components
    ]
    session.add_all(components)
    await session.flush()
    version.is_sealed = True
    await session.flush()
    return BomVersionView(
        id=version.id,
        template_id=template.id,
        version=version.version,
        created_by=version.created_by,
        components=[
            BomComponentView(variant_id=c.variant_id, quantity_per_unit=c.quantity, unit=c.unit)
            for c in components
        ],
    )


@router.get("/variants/{variant_id}", response_model=BomTemplateView)
async def get_bom_template(
    variant_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> BomTemplateView:
    template = await session.scalar(select(BomTemplate).where(BomTemplate.variant_id == variant_id))
    if template is None:
        raise HTTPException(404, "BOM definition not found")
    return BomTemplateView(
        id=template.id, variant_id=template.variant_id, created_by=template.created_by
    )


@router.get("/versions/{version_id}", response_model=BomVersionView)
async def get_bom_version(
    version_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> BomVersionView:
    version = await session.get(BomVersion, version_id)
    if version is None or not version.is_sealed:
        raise HTTPException(404, "BOM version not found")
    components = list(
        (
            await session.scalars(select(BomComponent).where(BomComponent.version_id == version.id))
        ).all()
    )
    return BomVersionView(
        id=version.id,
        template_id=version.template_id,
        version=version.version,
        created_by=version.created_by,
        components=[
            BomComponentView(variant_id=c.variant_id, quantity_per_unit=c.quantity, unit=c.unit)
            for c in components
        ],
    )


@router.post("/versions/{version_id}/calculate", response_model=BomVersionView)
async def calculate_bom(
    version_id: UUID,
    payload: TheoreticalCalculation,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> BomVersionView:
    version = await session.get(BomVersion, version_id)
    if version is None or not version.is_sealed:
        raise HTTPException(404, "BOM version not found")
    components = list(
        (
            await session.scalars(select(BomComponent).where(BomComponent.version_id == version.id))
        ).all()
    )
    return BomVersionView(
        id=version.id,
        template_id=version.template_id,
        version=version.version,
        created_by=version.created_by,
        components=[
            BomComponentView(
                variant_id=c.variant_id,
                quantity_per_unit=c.quantity,
                unit=c.unit,
                required_quantity=c.quantity * payload.quantity,
            )
            for c in components
        ],
    )
