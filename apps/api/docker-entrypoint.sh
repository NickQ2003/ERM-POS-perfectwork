#!/bin/sh
# Container entrypoint: apply pending migrations, then start the API.
#
# Migrations run serially before the server starts so that a fresh database is
# always migrated before the first request is served. Set RUN_MIGRATIONS=false
# to skip them (for example when a separate migration job owns the schema).
set -eu

if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    echo "applying database migrations..."
    alembic upgrade head
fi

exec "$@"
