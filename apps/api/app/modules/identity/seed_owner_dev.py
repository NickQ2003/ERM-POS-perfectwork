"""Provision the technical owner_dev account without business permissions."""

from __future__ import annotations

import asyncio
import os

from sqlalchemy import select, text

from app.core.config import get_settings
from app.db.models import Role, User, UserRole
from app.db.session import create_engine, create_session_factory
from app.modules.identity.security import hash_password, normalize_email


async def seed_owner_dev() -> None:
    email = normalize_email(os.environ.get("APP_OWNER_DEV_EMAIL", ""))
    password = os.environ.get("APP_OWNER_DEV_PASSWORD", "")
    if not email or not password:
        raise SystemExit("APP_OWNER_DEV_EMAIL and APP_OWNER_DEV_PASSWORD are required")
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
                    Role.name == "owner_dev",
                    UserRole.scope_type == "global",
                    UserRole.scope_id.is_(None),
                )
            )
            if owner_email is not None and owner_email != email:
                raise SystemExit("A different owner_dev already exists")
            role = await session.scalar(select(Role).where(Role.name == "owner_dev"))
            if role is None:
                role = Role(
                    name="owner_dev",
                    description="Technical bootstrap identity; no business access",
                    is_system=True,
                )
                session.add(role)
                await session.flush()
            user = await session.scalar(select(User).where(User.email == email))
            if user is None:
                user = User(
                    email=email,
                    password_hash=hash_password(password),
                    is_active=True,
                )
                session.add(user)
                await session.flush()
            elif (
                await session.scalar(
                    select(UserRole.id).where(
                        UserRole.user_id == user.id, UserRole.role_id == role.id
                    )
                )
                is None
            ):
                raise SystemExit("Owner_dev email belongs to a non-owner_dev account")
            assignment = await session.scalar(
                select(UserRole.id).where(
                    UserRole.user_id == user.id,
                    UserRole.role_id == role.id,
                    UserRole.scope_type == "global",
                    UserRole.scope_id.is_(None),
                )
            )
            if assignment is None:
                session.add(UserRole(user_id=user.id, role_id=role.id, scope_type="global"))
    finally:
        await engine.dispose()
    print("Owner_dev bootstrap completed")


if __name__ == "__main__":
    asyncio.run(seed_owner_dev())
