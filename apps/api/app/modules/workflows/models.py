"""Persistence for immutable, non-executable workflow definitions."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    JSON,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
    true,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, UUIDPrimaryKeyMixin


class WorkflowTemplate(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "workflow_templates"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    owner_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class WorkflowVersion(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "workflow_versions"
    __table_args__ = (UniqueConstraint("template_id", "version", name="template_version"),)

    template_id: Mapped[UUID] = mapped_column(
        ForeignKey("workflow_templates.id", ondelete="RESTRICT"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    definition: Mapped[dict[str, object]] = mapped_column(JSON, nullable=False)
    created_by: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )


class ProductPipelineVersion(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "product_pipeline_versions"
    __table_args__ = (
        Index(
            "uq_product_pipeline_base_version",
            "product_id",
            "version",
            unique=True,
            postgresql_where=text("variant_id IS NULL"),
            sqlite_where=text("variant_id IS NULL"),
        ),
        Index(
            "uq_product_pipeline_variant_version",
            "variant_id",
            "version",
            unique=True,
            postgresql_where=text("variant_id IS NOT NULL"),
            sqlite_where=text("variant_id IS NOT NULL"),
        ),
    )

    product_id: Mapped[UUID] = mapped_column(ForeignKey("catalog_products.id"))
    variant_id: Mapped[UUID | None] = mapped_column(ForeignKey("catalog_variants.id"))
    version: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ProductPipelineProcess(Base):
    __tablename__ = "product_pipeline_processes"

    pipeline_version_id: Mapped[UUID] = mapped_column(
        ForeignKey("product_pipeline_versions.id"), primary_key=True
    )
    position: Mapped[int] = mapped_column(primary_key=True)
    workflow_version_id: Mapped[UUID] = mapped_column(ForeignKey("workflow_versions.id"))
    enabled: Mapped[bool] = mapped_column(server_default=true())
    step_overrides: Mapped[dict[str, bool]] = mapped_column(JSON, server_default=text("'{}'"))
