#!/usr/bin/env bash
set -Eeuo pipefail

# Integration test: owns a unique Compose project and disposable DB volume.
root=$(cd "$(dirname "$0")/.." && pwd)
work=''
project=''
compose_created=0
work_created=0
if ! work=$(mktemp -d "${TMPDIR:-/tmp}/pg-backup-test.XXXXXX"); then
  printf 'Error: no se pudo crear el directorio temporal; no se limpiará ningún recurso Docker.\n' >&2
  exit 1
fi
work_created=1
project="pg-backup-test-$(basename "$work" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9-')"
export COMPOSE_PROJECT_NAME=$project
export COMPOSE_FILE="$work/compose.yaml"
cleanup() {
  if ((compose_created)) && [[ -n $work && -n $project && -f "$work/compose.yaml" && "$project" == pg-backup-test-* ]]; then
    docker compose -p "$project" -f "$work/compose.yaml" down --volumes --remove-orphans >/dev/null 2>&1 || true
  fi
  if ((work_created)) && [[ -n $work && "$work" == "${TMPDIR:-/tmp}"/pg-backup-test.* ]]; then
    rm -rf -- "$work"
  fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

cat >"$COMPOSE_FILE" <<'YAML'
services:
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: backup_test_source
      POSTGRES_USER: backup_test_user
      POSTGRES_PASSWORD: disposable-test-only-password
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U backup_test_user -d backup_test_source"]
      interval: 1s
      timeout: 2s
      retries: 30
YAML
compose_created=1

docker compose -f "$COMPOSE_FILE" up -d --wait db
docker compose -f "$COMPOSE_FILE" exec -T db psql -U backup_test_user -d backup_test_source \
  -v ON_ERROR_STOP=1 -c 'CREATE TABLE recovery_probe (value text NOT NULL)' \
  -c "INSERT INTO recovery_probe VALUES ('synthetic-restore-ok')" >/dev/null

archive="$work/source.dump"
"$root/scripts/backup-postgres.sh" "$archive"
if "$root/scripts/backup-postgres.sh" "$archive" >/dev/null 2>&1; then
  printf 'Fallo: backup sobrescribió un destino existente.\n' >&2
  exit 1
fi

"$root/scripts/restore-postgres.sh" "$archive" --confirm-create backup_test_restored backup_test_restored
actual=$(docker compose -f "$COMPOSE_FILE" exec -T db psql -U backup_test_user -d backup_test_restored \
  -v ON_ERROR_STOP=1 -Atc 'SELECT value FROM recovery_probe')
[[ $actual == synthetic-restore-ok ]]

if "$root/scripts/restore-postgres.sh" "$archive" --confirm-create backup_test_restored backup_test_restored >/dev/null 2>&1; then
  printf 'Fallo: restore aceptó una base destino existente.\n' >&2
  exit 1
fi
printf 'Pruebas aisladas OK: backup, restore y bloqueos de sobrescritura.\n'
