"""Run the full API quality suite with an isolated ephemeral PostgreSQL container."""

from __future__ import annotations

import subprocess
import time
import uuid
from pathlib import Path

IMAGE = "python:3.12-slim"
POSTGRES_IMAGE = "postgres:16-alpine"


def run(command: list[str], *, capture: bool = False) -> subprocess.CompletedProcess[str]:
    return subprocess.run(command, check=True, text=True, capture_output=capture)


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    suffix = uuid.uuid4().hex[:12]
    network = f"identity-test-{suffix}"
    postgres = f"identity-test-postgres-{suffix}"
    test_container = f"identity-test-python-{suffix}"
    run(["docker", "network", "create", network])
    try:
        run(
            [
                "docker",
                "run",
                "--detach",
                "--rm",
                "--name",
                postgres,
                "--network",
                network,
                "--network-alias",
                "db",
                "-p",
                "127.0.0.1::5432",
                "-e",
                "POSTGRES_USER=identity_test",
                "-e",
                "POSTGRES_PASSWORD=identity_test",
                "-e",
                "POSTGRES_DB=identity_test",
                POSTGRES_IMAGE,
            ]
        )
        for attempt in range(60):
            ready = subprocess.run(
                [
                    "docker",
                    "exec",
                    postgres,
                    "pg_isready",
                    "-U",
                    "identity_test",
                    "-d",
                    "identity_test",
                ],
                check=False,
                capture_output=True,
            )
            if ready.returncode == 0:
                break
            if attempt == 59:
                raise RuntimeError("ephemeral PostgreSQL did not become ready")
            time.sleep(1)
        run(
            [
                "docker",
                "run",
                "--rm",
                "--network",
                network,
                "-v",
                f"{root}:/work",
                "-w",
                "/work",
                "-e",
                "PYTHONPATH=/work",
                "-e",
                "TEST_DATABASE_URL=postgresql+asyncpg://identity_test:identity_test@db:5432/identity_test",
                "-e",
                "ALLOW_DESTRUCTIVE_TEST_DB=1",
                "--name",
                test_container,
                IMAGE,
                "sh",
                "-ec",
                "pip install --no-cache-dir -q -r requirements.txt -r requirements-dev.txt; "
                "pytest -q; ruff check app tests; ruff format --check app tests; mypy",
            ]
        )
    finally:
        subprocess.run(["docker", "rm", "--force", postgres], check=False, capture_output=True)
        subprocess.run(
            ["docker", "rm", "--force", test_container], check=False, capture_output=True
        )
        subprocess.run(["docker", "network", "rm", network], check=False, capture_output=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode) from error
