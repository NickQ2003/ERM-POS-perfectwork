"""Unit tests for identity secret handling."""

from __future__ import annotations

from unittest.mock import AsyncMock
from uuid import UUID

import pytest

from app.modules.identity.permissions import has_permission, resolve_overrides, scope_matches
from app.modules.identity.security import (
    hash_password,
    normalize_email,
    token_digest,
    verify_password,
)


def test_password_is_argon2id_and_not_reversible() -> None:
    encoded = hash_password("correct horse battery staple")
    assert encoded.startswith("$argon2id$")
    assert encoded != "correct horse battery staple"
    assert verify_password("correct horse battery staple", encoded)
    assert not verify_password("wrong password", encoded)


def test_password_minimum_length() -> None:
    with pytest.raises(ValueError):
        hash_password("short")


def test_malformed_password_hash_fails_closed() -> None:
    assert not verify_password("any password", "not-an-argon2-hash")


def test_email_is_trimmed_and_casefolded() -> None:
    assert normalize_email("  OWNER@Example.COM ") == "owner@example.com"


def test_token_digest_is_stable_and_not_plaintext() -> None:
    digest = token_digest("opaque-secret-token")
    assert digest == token_digest("opaque-secret-token")
    assert digest != "opaque-secret-token"


def test_permission_scope_requires_matching_company_or_global() -> None:
    assert scope_matches("global", None, "company", "company-1")
    assert scope_matches("company", "company-1", "company", "company-1")
    assert not scope_matches("company", "company-2", "company", "company-1")
    assert not scope_matches("company", "company-1", "global", None)


def test_permission_scope_matches_uuid_and_string_ids() -> None:
    company_id = UUID("8d64b5e8-7fb2-4e27-90b9-11f7bbb58f60")

    assert scope_matches("company", company_id, "company", str(company_id))


@pytest.mark.parametrize("overrides", [(False, True), (True, False)])
def test_deny_override_precedes_allow_regardless_of_order(
    overrides: tuple[bool, bool],
) -> None:
    assert not resolve_overrides(overrides, granted=True)


def test_allow_override_applies_when_no_deny_exists() -> None:
    assert resolve_overrides((True,), granted=False)


class QueryRows(list[tuple[object, ...]]):
    def all(self) -> list[tuple[object, ...]]:
        return list(self)


@pytest.mark.asyncio
async def test_company_request_requires_existing_uuid_company() -> None:
    session = AsyncMock()
    session.scalar.return_value = None  # No such company.
    user = type("UserStub", (), {"id": UUID(int=1)})()

    assert not await has_permission(session, user, "orders", "read", "company", "not-a-uuid")
    assert not await has_permission(
        session, user, "orders", "read", "company", "8d64b5e8-7fb2-4e27-90b9-11f7bbb58f60"
    )
    assert session.scalar.await_count == 1


@pytest.mark.asyncio
async def test_company_role_grant_cannot_cross_company() -> None:
    company_a = UUID("8d64b5e8-7fb2-4e27-90b9-11f7bbb58f60")
    company_b = UUID("98527323-7188-405a-b21a-bd088717e271")
    session = AsyncMock()
    session.scalar.side_effect = [company_b, None]
    session.execute.side_effect = [
        QueryRows([("company", str(company_a), "company")]),
        QueryRows([]),
    ]
    user = type("UserStub", (), {"id": UUID(int=1)})()

    assert not await has_permission(session, user, "orders", "read", "company", str(company_b))


@pytest.mark.asyncio
async def test_company_request_rejects_unknown_scope_types() -> None:
    session = AsyncMock()
    user = type("UserStub", (), {"id": UUID(int=1)})()

    assert not await has_permission(session, user, "orders", "read", "location", "abc")
    session.scalar.assert_not_awaited()


@pytest.mark.asyncio
async def test_global_permission_remains_usable_without_company_lookup() -> None:
    session = AsyncMock()
    session.scalar.return_value = None
    session.execute.side_effect = [QueryRows([("global", None, "global")]), QueryRows([])]
    user = type("UserStub", (), {"id": UUID(int=1)})()

    assert await has_permission(session, user, "orders", "read")
    session.scalar.assert_awaited_once()
