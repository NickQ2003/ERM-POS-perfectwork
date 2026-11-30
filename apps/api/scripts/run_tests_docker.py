"""Local (untracked) helper to run the test suite with Docker.

Usage::

    python3 scripts/run_tests_docker.py            # unit tests only
    python3 scripts/run_tests_docker.py --with-db  # use only with explicitly configured safe DB

This generic runner never opts into destructive database tests. Use
``scripts/test_suite_docker.py`` for integration tests; it creates and removes
its own isolated PostgreSQL container.
"""

from __future__ import annotations

import os
import subprocess
import sys

IMAGE = "python:3.12-slim"
WORKDIR = "/work"


def run(cmd: list[str]) -> int:
    print("+", " ".join(cmd), flush=True)
    return subprocess.call(cmd)


def main() -> int:
    extra = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    cmd = [
        "docker",
        "run",
        "--rm",
        "--network",
        "host",
        "-v",
        f"{root}:{WORKDIR}",
        "-w",
        WORKDIR,
        "-e",
        "PYTHONPATH=/work",
        IMAGE,
        "sh",
        "-c",
        "pip install --no-cache-dir -q -r requirements.txt -r requirements-dev.txt && "
        "python -m pytest -q " + " ".join(extra),
    ]
    database_url = os.getenv("TEST_DATABASE_URL")
    if database_url:
        cmd[cmd.index(IMAGE) : cmd.index(IMAGE)] = ["-e", f"TEST_DATABASE_URL={database_url}"]
    return run(cmd)


if __name__ == "__main__":
    raise SystemExit(main())
