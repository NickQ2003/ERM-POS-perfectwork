"""Queries for effective commercial COP prices."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.sql.selectable import Subquery

from app.modules.catalog.models import ChannelPrice


def current_cop_price_conditions(
    company_id: UUID, channel: str, at: datetime
) -> tuple[ColumnElement[bool], ...]:
    return (
        ChannelPrice.company_id == company_id,
        ChannelPrice.channel == channel,
        ChannelPrice.currency == "COP",
        ChannelPrice.valid_from <= at,
        ChannelPrice.valid_to.is_(None) | (ChannelPrice.valid_to > at),
    )


def current_cop_price_by_variant(company_id: UUID, channel: str, at: datetime) -> Subquery:
    amount = func.max(ChannelPrice.amount)
    return (
        select(ChannelPrice.variant_id, amount.label("amount"))
        .where(*current_cop_price_conditions(company_id, channel, at))
        .group_by(ChannelPrice.variant_id)
        .having(func.count() == 1, amount > 0)
        .subquery()
    )
