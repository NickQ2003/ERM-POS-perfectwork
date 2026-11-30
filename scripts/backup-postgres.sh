#!/usr/bin/env bash
set -Eeuo pipefail

# Dump the database configured in the local Compose `db` service.
if (($# != 1)); then
  printf 'Uso: %s <archivo-destino.dump>\n' "$0" >&2
  exit 2
fi

destination=$1
if [[ -e "$destination" || -L "$destination" ]]; then
  printf 'Error: el destino ya existe; no se sobrescribirá.\n' >&2
  exit 1
fi
if [[ ! -d "$(dirname "$destination")" ]]; then
  printf 'Error: el directorio destino no existe.\n' >&2
  exit 1
fi

printf 'Aviso: el directorio destino puede ser compartido; este script no verifica ni cambia sus permisos. Use una ubicación privada con acceso restringido.\n' >&2

umask 077
if ! temporary=$(mktemp "${destination}.tmp.XXXXXX"); then
  printf 'Error: no se pudo crear un archivo temporal privado.\n' >&2
  exit 1
fi
cleanup() { rm -f -- "$temporary"; }
trap cleanup EXIT HUP INT TERM

if ! docker compose exec -T db sh -ec \
  'exec pg_dump --format=custom --no-owner --no-acl --username="$POSTGRES_USER" --dbname="$POSTGRES_DB"' \
  >"$temporary"; then
  printf 'Error: pg_dump falló; no se publicó el archivo.\n' >&2
  exit 1
fi
if [[ ! -s "$temporary" ]]; then
  printf 'Error: pg_dump produjo un archivo vacío.\n' >&2
  exit 1
fi
if ! ln "$temporary" "$destination"; then
  printf 'Error: no se pudo publicar el backup; el destino puede existir.\n' >&2
  exit 1
fi
rm -- "$temporary"
trap - EXIT HUP INT TERM
printf 'Backup creado: %s\n' "$destination"
