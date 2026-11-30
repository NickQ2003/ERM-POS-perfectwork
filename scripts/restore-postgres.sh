#!/usr/bin/env bash
set -Eeuo pipefail

if (($# != 4)) || [[ $2 != --confirm-create ]] || [[ $3 != "$4" ]]; then
  printf 'Uso: %s <archivo.dump> --confirm-create <nombre-db-nueva> <repetir-nombre>\n' "$0" >&2
  printf 'La restauración solo crea una base inexistente; nunca reemplaza una existente.\n' >&2
  exit 2
fi

archive=$1
target=$3
if [[ ! -f "$archive" || ! -r "$archive" || -L "$archive" ]]; then
  printf 'Error: el archivo no existe, no es regular, o no se puede leer.\n' >&2
  exit 1
fi
if [[ ! $target =~ ^[a-zA-Z][a-zA-Z0-9_]{0,62}$ ]] || [[ $target == postgres || $target == template0 || $target == template1 ]]; then
  printf 'Error: nombre de base de datos no permitido.\n' >&2
  exit 2
fi

printf 'ADVERTENCIA: se creará la base nueva "%s" en el servicio Compose db.\n' "$target" >&2
printf 'No se modificará una base existente. Verifique que el contexto Compose es el esperado.\n' >&2

# Database names are restricted above; credentials remain in the container environment.
if ! docker compose exec -T db sh -ec '
  target=$1
  exists=$(psql --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 \
    --username="$POSTGRES_USER" --dbname=postgres \
    --command="SELECT 1 FROM pg_database WHERE datname = \$\$$target\$\$")
  if [ "$exists" = 1 ]; then
    echo "Error: la base destino ya existe; no se tocará." >&2
    exit 1
  fi
  createdb --username="$POSTGRES_USER" --maintenance-db=postgres "$target"
' sh "$target"; then
  printf 'Error: no se pudo crear la base destino; no se restauró el archivo.\n' >&2
  exit 1
fi

if ! docker compose exec -T db sh -ec \
  'exec pg_restore --exit-on-error --no-owner --no-acl --username="$POSTGRES_USER" --dbname="$1"' \
  sh "$target" <"$archive"; then
  printf 'Error: la restauración falló. La base nueva puede estar incompleta; no se eliminará automáticamente.\n' >&2
  exit 1
fi
printf 'Restauración completada en la base nueva "%s".\n' "$target"
