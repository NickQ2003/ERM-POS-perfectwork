"""One-time, idempotent owner bootstrap. Run with ``python -m app.modules.identity.seed_owner``."""

from __future__ import annotations

import asyncio
import os

from sqlalchemy import select, text

from app.core.config import get_settings
from app.db.models import Permission, Role, RolePermission, User, UserRole
from app.db.session import create_engine, create_session_factory
from app.modules.identity.security import hash_password, normalize_email


async def seed_owner() -> None:
    email = normalize_email(os.environ.get("APP_OWNER_EMAIL", ""))
    password = os.environ.get("APP_OWNER_PASSWORD", "")
    if not email or not password:
        raise SystemExit("APP_OWNER_EMAIL and APP_OWNER_PASSWORD are required")
    password_hash = hash_password(password)
    engine = create_engine(get_settings())
    if engine is None:
        raise SystemExit("APP_DATABASE_URL is required")
    try:
        factory = create_session_factory(engine)
        async with factory() as session, session.begin():
            await session.execute(text("SELECT pg_advisory_xact_lock(731904221)"))
            owner_email = await session.scalar(
                select(User.email)
                .join(UserRole, UserRole.user_id == User.id)
                .join(Role, Role.id == UserRole.role_id)
                .where(
                    Role.name == "owner",
                    UserRole.scope_type == "global",
                    UserRole.scope_id.is_(None),
                )
            )
            if owner_email is not None and owner_email != email:
                raise SystemExit("A different global owner already exists")
            user = await session.scalar(select(User).where(User.email == email))
            is_new_user = user is None
            if user is None:
                user = User(email=email, password_hash=password_hash, is_active=True)
                session.add(user)
                await session.flush()
            role = await session.scalar(select(Role).where(Role.name == "owner"))
            existing_assignment = None
            if not is_new_user and role is not None:
                existing_assignment = await session.scalar(
                    select(UserRole).where(
                        UserRole.user_id == user.id,
                        UserRole.role_id == role.id,
                        UserRole.scope_type == "global",
                        UserRole.scope_id.is_(None),
                    )
                )
            if not is_new_user and existing_assignment is None:
                raise SystemExit(
                    "Owner email already belongs to a non-owner account; refusing promotion"
                )
            if role is None:
                role = Role(
                    name="owner", description="Propietario global del sistema", is_system=True
                )
                session.add(role)
                await session.flush()
            assignment = await session.scalar(
                select(UserRole).where(
                    UserRole.user_id == user.id,
                    UserRole.role_id == role.id,
                    UserRole.scope_type == "global",
                    UserRole.scope_id.is_(None),
                )
            )
            if assignment is None:
                session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
            permissions = (await session.scalars(select(Permission))).all()
            for permission in permissions:
                existing = await session.scalar(
                    select(RolePermission).where(
                        RolePermission.role_id == role.id,
                        RolePermission.permission_id == permission.id,
                        RolePermission.scope_type == "global",
                    )
                )
                if existing is None:
                    session.add(
                        RolePermission(
                            role_id=role.id,
                            permission_id=permission.id,
                            scope_type="global",
                        )
                    )
    finally:
        await engine.dispose()
    print("Owner bootstrap completed")


if __name__ == "__main__":
    asyncio.run(seed_owner())
