"""Password hashing and opaque session-token helpers."""

from __future__ import annotations

import hashlib
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

_hasher = PasswordHasher(time_cost=3, memory_cost=65536, parallelism=2)

# Fixed Argon2id hash used to perform a password verification when no active
# account can be checked. Its password is intentionally not retained.
DUMMY_PASSWORD_HASH = (
    "$argon2id$v=19$m=65536,t=3,p=2$nSuc2hBlrvbfpImOyqDM1A$"
    "3sNOwqpJvrpoDd0jbnTfZ03m/2QHzH8d1BGlv4tLxr8"
)


def hash_password(password: str) -> str:
    if len(password) < 12:
        raise ValueError("Password must contain at least 12 characters")
    return _hasher.hash(password)


def verify_password(password: str, encoded: str) -> bool:
    try:
        return _hasher.verify(encoded, password)
    except (InvalidHashError, VerifyMismatchError, ValueError):
        return False


def normalize_email(email: str) -> str:
    """Canonical form shared by authentication, user creation, and seed."""
    return email.strip().casefold()


def new_session_token() -> str:
    return secrets.token_urlsafe(32)


def token_digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
