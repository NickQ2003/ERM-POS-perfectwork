"""Owner-only catalog and company/channel pricing API."""

from __future__ import annotations

import warnings
from collections.abc import Iterator
from datetime import UTC, datetime
from decimal import Decimal
from io import BytesIO
from typing import cast
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.responses import StreamingResponse

from app.db.models import Role, User, UserRole
from app.db.session import get_session
from app.modules.catalog.locks import lock_catalog_rows
from app.modules.catalog.models import (
    CatalogAttribute,
    CatalogCategory,
    CatalogProduct,
    CatalogProductCategory,
    CatalogProductMedia,
    CatalogVariant,
    ChannelPrice,
    ChannelProduct,
)
from app.modules.identity.router import current_user

router = APIRouter(prefix="/catalog", tags=["catalog"])
MAX_MEDIA_BYTES = 5 * 1024 * 1024
MAX_IMAGE_PIXELS = 40_000_000
MAX_IMAGE_EDGE = 12_000


async def _read_bounded_image(request: Request) -> bytes:
    body = bytearray()
    async for chunk in request.stream():
        if len(body) + len(chunk) > MAX_MEDIA_BYTES:
            raise HTTPException(413, "Image exceeds the 5 MiB limit")
        body.extend(chunk)
    if not body:
        raise HTTPException(422, "Image body cannot be empty")
    return bytes(body)


def _validate_and_reencode_image(data: bytes, content_type: str) -> bytes:
    from PIL import Image, ImageOps, UnidentifiedImageError

    expected_format = {"image/jpeg": "JPEG", "image/png": "PNG"}[content_type]
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data), formats=["JPEG", "PNG"]) as image:
                if image.format != expected_format or getattr(image, "n_frames", 1) != 1:
                    raise HTTPException(415, "Image content does not match its supported type")
                width, height = image.size
                if (
                    width < 1
                    or height < 1
                    or width > MAX_IMAGE_EDGE
                    or height > MAX_IMAGE_EDGE
                    or width * height > MAX_IMAGE_PIXELS
                ):
                    raise HTTPException(422, "Image dimensions exceed the supported limits")
                image.verify()
            with Image.open(BytesIO(data), formats=[expected_format]) as image:
                image.load()
                normalized = ImageOps.exif_transpose(image)
                if expected_format == "JPEG":
                    normalized = normalized.convert("RGB")
                elif normalized.mode not in ("RGB", "RGBA"):
                    normalized = normalized.convert("RGBA")
                output = BytesIO()
                normalized.save(output, format=expected_format, optimize=True)
                result = output.getvalue()
    except HTTPException:
        raise
    except (
        Image.DecompressionBombError,
        UnidentifiedImageError,
        OSError,
        SyntaxError,
        ValueError,
        Warning,
    ) as error:
        raise HTTPException(422, "Image cannot be decoded safely") from error
    if len(result) > MAX_MEDIA_BYTES:
        raise HTTPException(422, "Re-encoded image exceeds the 5 MiB limit")
    return result


async def _lock_price_scope(
    session: AsyncSession, variant_id: UUID, company_id: UUID, channel: str
) -> None:
    key = f"catalog-price:{variant_id}:{company_id}:{channel}"
    await session.execute(
        text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": key}
    )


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


class ProductInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    product_type: str = Field(pattern=r"^(physical|raw_material|sellable)$")


class CatalogDefinitionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=200)
    description: str | None = None


class CatalogDefinitionPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def reject_null_name(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Field cannot be null")
        return value


def _definition_result(item: CatalogCategory | CatalogAttribute) -> dict[str, object]:
    return {
        "id": str(item.id),
        "name": item.name,
        "description": item.description,
        "is_active": item.is_active,
    }


def _definition_router(
    name: str, model: type[CatalogCategory] | type[CatalogAttribute]
) -> APIRouter:
    routes = APIRouter(prefix=f"/{name}")

    @routes.post("", status_code=201)
    async def create_definition(
        payload: CatalogDefinitionInput,
        _: User = Depends(require_global_owner),
        session: AsyncSession = Depends(get_session),
    ) -> dict[str, object]:
        item = model(**payload.model_dump())
        session.add(item)
        await session.flush()
        return _definition_result(item)

    @routes.get("")
    async def list_definitions(
        page: int = Query(1, ge=1),
        page_size: int = Query(20, ge=1, le=100),
        search: str | None = None,
        _: User = Depends(require_global_owner),
        session: AsyncSession = Depends(get_session),
    ) -> dict[str, object]:
        query = select(model).where(model.deleted_at.is_(None))
        if search:
            query = query.where(model.name.ilike(f"%{search}%"))
        total = await session.scalar(select(func.count()).select_from(query.subquery()))
        items = cast(
            list[CatalogCategory | CatalogAttribute],
            (
                await session.scalars(
                    query.order_by(model.created_at.desc(), model.id)
                    .offset((page - 1) * page_size)
                    .limit(page_size)
                )
            ).all(),
        )
        return {
            "data": [_definition_result(item) for item in items],
            "page": page,
            "page_size": page_size,
            "total": total,
        }

    @routes.patch("/{item_id}")
    async def patch_definition(
        item_id: UUID,
        payload: CatalogDefinitionPatch,
        _: User = Depends(require_global_owner),
        session: AsyncSession = Depends(get_session),
    ) -> dict[str, object]:
        item = cast(
            CatalogCategory | CatalogAttribute | None,
            await session.scalar(select(model).where(model.id == item_id).with_for_update()),
        )
        if item is None or item.deleted_at is not None:
            raise HTTPException(404, f"{name[:-1].capitalize()} not found")
        changes = payload.model_dump(exclude_unset=True)
        if not changes:
            raise HTTPException(422, "At least one field is required")
        for field, value in changes.items():
            setattr(item, field, value)
        return _definition_result(item)

    @routes.delete("/{item_id}", status_code=204, response_class=Response)
    async def delete_definition(
        item_id: UUID,
        _: User = Depends(require_global_owner),
        session: AsyncSession = Depends(get_session),
    ) -> Response:
        item = cast(
            CatalogCategory | CatalogAttribute | None,
            await session.scalar(select(model).where(model.id == item_id).with_for_update()),
        )
        if item is None or item.deleted_at is not None:
            raise HTTPException(404, f"{name[:-1].capitalize()} not found")
        item.deleted_at = datetime.now(UTC)
        item.is_active = False
        return Response(status_code=204)

    return routes


router.include_router(_definition_router("categories", CatalogCategory))
router.include_router(_definition_router("attributes", CatalogAttribute))


@router.post("/products/{product_id}/media", status_code=201)
async def create_product_media(
    product_id: UUID,
    request: Request,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    content_type = request.headers.get("content-type", "").lower()
    if content_type not in {"image/jpeg", "image/png"}:
        raise HTTPException(415, "Only image/jpeg and image/png are supported")
    source = await _read_bounded_image(request)
    data = _validate_and_reencode_image(source, content_type)
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    if product is None or product.deleted_at is not None or not product.is_active:
        raise HTTPException(404, "Active product not found")
    media = CatalogProductMedia(product_id=product_id, content_type=content_type, data=data)
    session.add(media)
    await session.flush()
    return {"id": str(media.id), "content_type": media.content_type}


@router.get("/products/{product_id}/media")
async def list_product_media(
    product_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, str]]:
    product = await session.get(CatalogProduct, product_id)
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Product not found")
    media_items = await session.scalars(
        select(CatalogProductMedia)
        .where(
            CatalogProductMedia.product_id == product_id,
            CatalogProductMedia.deleted_at.is_(None),
        )
        .order_by(CatalogProductMedia.created_at, CatalogProductMedia.id)
    )
    return [{"id": str(media.id), "content_type": media.content_type} for media in media_items]


@router.get("/products/{product_id}/media/{media_id}/content")
async def get_product_media_content(
    product_id: UUID,
    media_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> StreamingResponse:
    media = await session.scalar(
        select(CatalogProductMedia).where(
            CatalogProductMedia.id == media_id,
            CatalogProductMedia.product_id == product_id,
            CatalogProductMedia.deleted_at.is_(None),
            CatalogProductMedia.data.is_not(None),
        )
    )
    if media is None:
        raise HTTPException(404, "Media not found")
    data = media.data

    def chunks() -> Iterator[bytes]:
        for offset in range(0, len(data), 64 * 1024):
            yield data[offset : offset + 64 * 1024]

    return StreamingResponse(
        chunks(),
        media_type=media.content_type,
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.delete("/products/{product_id}/media/{media_id}", status_code=204, response_class=Response)
async def delete_product_media(
    product_id: UUID,
    media_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    media = await session.scalar(
        select(CatalogProductMedia)
        .where(
            CatalogProductMedia.id == media_id,
            CatalogProductMedia.product_id == product_id,
            CatalogProductMedia.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if media is None:
        raise HTTPException(404, "Media not found")
    media.deleted_at = datetime.now(UTC)
    return Response(status_code=204)


@router.put("/products/{product_id}/categories/{category_id}", status_code=200)
async def associate_product_category(
    product_id: UUID,
    category_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    # All association writers acquire locks in product -> category order. Deactivation
    # and soft deletion lock only their respective row, avoiding lock-order cycles.
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    category = await session.scalar(
        select(CatalogCategory).where(CatalogCategory.id == category_id).with_for_update()
    )
    if product is None or product.deleted_at is not None or not product.is_active:
        raise HTTPException(404, "Active product not found")
    if category is None or category.deleted_at is not None or not category.is_active:
        raise HTTPException(404, "Active category not found")

    # PUT is deliberately idempotent: repeated/concurrent requests return the same
    # successful representation. The database unique key arbitrates races.
    statement = (
        pg_insert(CatalogProductCategory)
        .values(product_id=product_id, category_id=category_id)
        .on_conflict_do_nothing(constraint="uq_catalog_product_categories_pair")
    )
    await session.execute(statement)
    return {"product_id": str(product_id), "category_id": str(category_id)}


@router.delete(
    "/products/{product_id}/categories/{category_id}", status_code=204, response_class=Response
)
async def disassociate_product_category(
    product_id: UUID,
    category_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    category = await session.scalar(
        select(CatalogCategory).where(CatalogCategory.id == category_id).with_for_update()
    )
    if product is None or product.deleted_at is not None or not product.is_active:
        raise HTTPException(404, "Active product not found")
    if category is None:
        raise HTTPException(404, "Category not found")
    await session.execute(
        delete(CatalogProductCategory).where(
            CatalogProductCategory.product_id == product_id,
            CatalogProductCategory.category_id == category_id,
        )
    )
    return Response(status_code=204)


@router.get("/products/{product_id}/categories")
async def list_product_categories(
    product_id: UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    product = await session.get(CatalogProduct, product_id)
    if product is None or product.deleted_at is not None or not product.is_active:
        raise HTTPException(404, "Active product not found")
    query = (
        select(CatalogCategory)
        .join(CatalogProductCategory, CatalogProductCategory.category_id == CatalogCategory.id)
        .where(
            CatalogProductCategory.product_id == product_id,
            CatalogCategory.deleted_at.is_(None),
            CatalogCategory.is_active.is_(True),
        )
    )
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    categories = (
        await session.scalars(
            query.order_by(CatalogCategory.created_at.desc(), CatalogCategory.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    return {
        "data": [_definition_result(category) for category in categories],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


class ProductPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    product_type: str | None = Field(default=None, pattern=r"^(physical|raw_material|sellable)$")
    is_active: bool | None = None

    @field_validator("name", "product_type")
    @classmethod
    def reject_null_required_values(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Field cannot be null")
        return value


class VariantPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku: str | None = Field(default=None, min_length=1, max_length=100)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    is_active: bool | None = None

    @field_validator("sku", "name")
    @classmethod
    def reject_null_required_values(cls, value: str | None) -> str | None:
        if value is None:
            raise ValueError("Field cannot be null")
        return value


class VariantInput(BaseModel):
    sku: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=200)


class PriceInput(BaseModel):
    company_id: UUID
    channel: str = Field(pattern=r"^(pos|perfectwork_web|supercupos_web)$")
    amount: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    valid_from: datetime | None = None
    valid_to: datetime | None = None

    @field_validator("valid_from", "valid_to")
    @classmethod
    def require_timezone(cls, value: datetime | None) -> datetime | None:
        if value is not None and (value.tzinfo is None or value.utcoffset() is None):
            raise ValueError("Datetime values must include a timezone")
        return value


class PublicationInput(BaseModel):
    company_id: UUID
    channel: str = Field(pattern=r"^(pos|perfectwork_web|supercupos_web)$")
    is_published: bool


@router.post("/products", status_code=201)
async def create_product(
    payload: ProductInput,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    product = CatalogProduct(**payload.model_dump())
    session.add(product)
    await session.flush()
    return {"id": str(product.id), **payload.model_dump(), "is_active": product.is_active}


@router.get("/products")
async def list_products(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    search: str | None = None,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    query = select(CatalogProduct).where(CatalogProduct.deleted_at.is_(None))
    if search:
        query = query.where(CatalogProduct.name.ilike(f"%{search}%"))
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    products = (
        await session.scalars(
            query.order_by(CatalogProduct.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    return {
        "data": [
            {
                "id": str(p.id),
                "name": p.name,
                "description": p.description,
                "product_type": p.product_type,
                "is_active": p.is_active,
            }
            for p in products
        ],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.get("/products/{product_id}")
async def get_product(
    product_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    product = await session.scalar(
        select(CatalogProduct).where(
            CatalogProduct.id == product_id,
            CatalogProduct.deleted_at.is_(None),
        )
    )
    if product is None:
        raise HTTPException(404, "Product not found")
    return {
        "id": str(product.id),
        "name": product.name,
        "description": product.description,
        "product_type": product.product_type,
        "is_active": product.is_active,
    }


@router.patch("/products/{product_id}")
async def patch_product(
    product_id: UUID,
    payload: ProductPatch,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    child_ids = set(
        (
            await session.scalars(
                select(CatalogVariant.id).where(CatalogVariant.product_id == product_id)
            )
        ).all()
    )
    await lock_catalog_rows(session, child_ids | {product_id})
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Product not found")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, "At least one field is required")
    for field, value in changes.items():
        setattr(product, field, value)
    if product.is_active is False:
        variants = await session.scalars(
            select(CatalogVariant).where(CatalogVariant.product_id == product_id)
        )
        variant_ids = []
        for variant in variants:
            variant.is_active = False
            variant_ids.append(variant.id)
        if variant_ids:
            publications = await session.scalars(
                select(ChannelProduct).where(ChannelProduct.variant_id.in_(variant_ids))
            )
            for publication in publications:
                publication.is_published = False
    return {
        "id": str(product.id),
        "name": product.name,
        "description": product.description,
        "product_type": product.product_type,
        "is_active": product.is_active,
    }


@router.get("/products/{product_id}/variants")
async def list_product_variants(
    product_id: UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Product not found")
    query = select(CatalogVariant).where(
        CatalogVariant.product_id == product_id,
        CatalogVariant.deleted_at.is_(None),
    )
    total = await session.scalar(select(func.count()).select_from(query.subquery()))
    variants = (
        await session.scalars(
            query.order_by(CatalogVariant.created_at.desc(), CatalogVariant.id)
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()
    return {
        "data": [
            {
                "id": str(variant.id),
                "product_id": str(variant.product_id),
                "sku": variant.sku,
                "name": variant.name,
                "is_active": variant.is_active,
            }
            for variant in variants
        ],
        "page": page,
        "page_size": page_size,
        "total": total,
    }


@router.post("/products/{product_id}/variants", status_code=201)
async def create_variant(
    product_id: UUID,
    payload: VariantInput,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    await lock_catalog_rows(session, {product_id})
    product = await session.scalar(
        select(CatalogProduct).where(CatalogProduct.id == product_id).with_for_update()
    )
    if product is None or product.deleted_at is not None or not product.is_active:
        raise HTTPException(404, "Product not found")
    variant = CatalogVariant(product_id=product_id, **payload.model_dump())
    session.add(variant)
    try:
        await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "SKU already exists") from error
    return {
        "id": str(variant.id),
        "product_id": str(product_id),
        "sku": variant.sku,
        "name": variant.name,
    }


@router.patch("/variants/{variant_id}")
async def patch_variant(
    variant_id: UUID,
    payload: VariantPatch,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    await lock_catalog_rows(session, {variant_id})
    variant = await session.get(CatalogVariant, variant_id)
    if variant is None or variant.deleted_at is not None:
        raise HTTPException(404, "Variant not found")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, "At least one field is required")
    if changes.get("is_active") is True:
        product = await session.get(CatalogProduct, variant.product_id)
        if product is None or product.deleted_at is not None or not product.is_active:
            raise HTTPException(
                409, "Cannot activate a variant when its product is inactive or deleted"
            )
    was_active = variant.is_active
    for field, value in changes.items():
        setattr(variant, field, value)
    try:
        await session.flush()
    except IntegrityError as error:
        raise HTTPException(409, "SKU already exists") from error
    if was_active and variant.is_active is False:
        publications = await session.scalars(
            select(ChannelProduct).where(ChannelProduct.variant_id == variant_id)
        )
        for publication in publications:
            publication.is_published = False
    return {
        "id": str(variant.id),
        "product_id": str(variant.product_id),
        "sku": variant.sku,
        "name": variant.name,
        "is_active": variant.is_active,
    }


@router.put("/variants/{variant_id}/publication", status_code=200)
async def set_publication(
    variant_id: UUID,
    payload: PublicationInput,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    await _lock_price_scope(session, variant_id, payload.company_id, payload.channel)
    if await session.get(CatalogVariant, variant_id) is None:
        raise HTTPException(404, "Variant not found")
    company_product = await session.scalar(
        select(ChannelProduct).where(
            ChannelProduct.variant_id == variant_id,
            ChannelProduct.company_id == payload.company_id,
            ChannelProduct.channel == payload.channel,
        )
    )
    if company_product is None:
        company_product = ChannelProduct(variant_id=variant_id, **payload.model_dump())
        try:
            async with session.begin_nested():
                session.add(company_product)
                await session.flush()
        except IntegrityError:
            # A concurrent request may have inserted the same unique key.
            company_product = await session.scalar(
                select(ChannelProduct).where(
                    ChannelProduct.variant_id == variant_id,
                    ChannelProduct.company_id == payload.company_id,
                    ChannelProduct.channel == payload.channel,
                )
            )
            if company_product is None:
                raise
            company_product.is_published = payload.is_published
    else:
        company_product.is_published = payload.is_published
    return {
        "variant_id": str(variant_id),
        "company_id": str(payload.company_id),
        "channel": payload.channel,
        "is_published": payload.is_published,
    }


@router.post("/variants/{variant_id}/prices", status_code=201)
async def create_price(
    variant_id: UUID,
    payload: PriceInput,
    actor: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> dict[str, object]:
    await _lock_price_scope(session, variant_id, payload.company_id, payload.channel)
    if await session.get(CatalogVariant, variant_id) is None:
        raise HTTPException(404, "Variant not found")
    starts = payload.valid_from or datetime.now(UTC)
    if payload.valid_to is not None and payload.valid_to <= starts:
        raise HTTPException(422, "valid_to must be later than valid_from")
    price = ChannelPrice(
        variant_id=variant_id,
        company_id=payload.company_id,
        channel=payload.channel,
        amount=payload.amount,
        valid_from=starts,
        valid_to=payload.valid_to,
        changed_by=actor.id,
    )
    session.add(price)
    await session.flush()
    return {
        "id": str(price.id),
        "variant_id": str(variant_id),
        "company_id": str(price.company_id),
        "channel": price.channel,
        "amount": str(price.amount),
        "currency": price.currency,
        "valid_from": price.valid_from,
        "valid_to": price.valid_to,
    }


@router.get("/variants/{variant_id}/prices")
async def list_prices(
    variant_id: UUID,
    company_id: UUID | None = None,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> list[dict[str, object]]:
    query = select(ChannelPrice).where(ChannelPrice.variant_id == variant_id)
    if company_id is not None:
        query = query.where(ChannelPrice.company_id == company_id)
    prices = (await session.scalars(query.order_by(ChannelPrice.valid_from.desc()))).all()
    return [
        {
            "id": str(p.id),
            "company_id": str(p.company_id),
            "channel": p.channel,
            "amount": str(p.amount),
            "currency": p.currency,
            "valid_from": p.valid_from,
            "valid_to": p.valid_to,
        }
        for p in prices
    ]


@router.delete("/products/{product_id}", status_code=204, response_class=Response)
async def soft_delete_product(
    product_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    child_ids = set(
        (
            await session.scalars(
                select(CatalogVariant.id).where(CatalogVariant.product_id == product_id)
            )
        ).all()
    )
    await lock_catalog_rows(session, child_ids | {product_id})
    product = await session.get(CatalogProduct, product_id)
    if product is None or product.deleted_at is not None:
        raise HTTPException(404, "Product not found")
    product.deleted_at = datetime.now(UTC)
    product.is_active = False
    variants = await session.scalars(
        select(CatalogVariant).where(
            CatalogVariant.product_id == product_id, CatalogVariant.deleted_at.is_(None)
        )
    )
    for variant in variants:
        variant.is_active = False
    publications = await session.scalars(
        select(ChannelProduct)
        .join(CatalogVariant, CatalogVariant.id == ChannelProduct.variant_id)
        .where(CatalogVariant.product_id == product_id)
    )
    for publication in publications:
        publication.is_published = False
    return Response(status_code=204)


@router.delete("/variants/{variant_id}", status_code=204, response_class=Response)
async def soft_delete_variant(
    variant_id: UUID,
    _: User = Depends(require_global_owner),
    session: AsyncSession = Depends(get_session),
) -> Response:
    await lock_catalog_rows(session, {variant_id})
    variant = await session.get(CatalogVariant, variant_id)
    if variant is None or variant.deleted_at is not None:
        raise HTTPException(404, "Variant not found")
    variant.deleted_at = datetime.now(UTC)
    variant.is_active = False
    publications = await session.scalars(
        select(ChannelProduct).where(ChannelProduct.variant_id == variant_id)
    )
    for publication in publications:
        publication.is_published = False
    return Response(status_code=204)
