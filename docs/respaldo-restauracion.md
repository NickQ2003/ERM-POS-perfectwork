# Respaldo y restauración local de PostgreSQL

Este procedimiento es **solo para desarrollo local** y para la configuración Compose del repositorio (`db`, PostgreSQL 16). No configura copias externas, cifrado en reposo, retención, automatización ni recuperación de producción. No establece RPO/RTO. Para piloto/producción hacen falta almacenamiento externo protegido, política aprobada, credenciales operativas y una prueba separada.

## Requisitos y seguridad

- Docker con Compose v2 y el servicio `db` iniciado (`docker compose up -d db`).
- Ejecutar desde la raíz del repositorio y confirmar que el contexto/proyecto Compose apunta al entorno local correcto. Los scripts no leen `.env` en el host ni imprimen contraseñas; Docker Compose toma su configuración habitual y `pg_dump`/`pg_restore` reciben usuario y base desde el entorno interno del contenedor.
- El archivo de backup puede contener datos personales y comerciales: guárdelo en una ubicación privada, con permisos restringidos, y elimínelo según la política acordada. El formato custom no cifra el contenido.
- El backup crea un destino nuevo y falla si el archivo ya existe. No se reemplaza automáticamente.
- **Restaurar cambia datos.** El script de restore solo crea una base nueva inexistente y falla si el nombre ya existe. No soporta reemplazo, borrado ni restauración sobre una base con datos. Verifique el nombre del proyecto/contexto Compose antes de confirmar. Si la restauración falla a mitad, la base nueva puede quedar incompleta; no se borra automáticamente.
- El destino de backup debe estar en un directorio existente. El script advierte que no verifica ni cambia permisos del directorio (incluidos los ya existentes); un directorio compartido, sincronizado públicamente o accesible por otros usuarios puede exponer el dump aunque el archivo nuevo se cree con permisos privados. Use una ubicación privada y revise sus permisos por separado.

## Crear backup

```sh
docker compose up -d db
umask 077
./scripts/backup-postgres.sh "$HOME/admin-gran-formato-$(date +%Y%m%d-%H%M%S).dump"
```

El resultado usa `pg_dump` en formato custom, sin propietario ni ACL; se restaura con `pg_restore`. El proceso publica el archivo solo después de que `pg_dump` termine correctamente.

## Restaurar en una base nueva

Antes de ejecutar, revise el archivo y confirme que el destino es el proyecto local deseado. El texto repetido es una confirmación explícita del nombre exacto de la base:

```sh
./scripts/restore-postgres.sh \
  "$HOME/admin-gran-formato-20261130-120000.dump" \
  --confirm-create \
  admin_gran_formato_recovery \
  admin_gran_formato_recovery
```

El nombre de destino debe empezar con una letra y contener solo letras ASCII, dígitos o `_` (máximo 63 caracteres). Elegir un nombre no reemplaza validar el proyecto Compose. La restauración no cambia la base configurada en `POSTGRES_DB`; la aplicación tampoco empezará a usar el destino automáticamente. Validar integridad y decidir el cambio de configuración por un procedimiento independiente antes de cualquier uso.

## Prueba reproducible (DB efímera propia)

El test crea su propio proyecto Compose con nombre aleatorio, volumen aislado y contraseña ficticia temporal; al terminar intenta bajar ese proyecto y eliminar su volumen, únicamente si pudo crear su directorio temporal y su archivo Compose. Nunca usa el proyecto Compose normal del repositorio. Si `mktemp` falla no intenta limpiar recursos Docker:

```sh
./scripts/test-postgres-backup-restore.sh
```

No ejecute `docker compose down -v` manualmente sobre otros proyectos para limpiar pruebas. Si el proceso fue interrumpido abruptamente, identifique el proyecto `pg-backup-test-*` exacto antes de limpiar cualquier recurso.

## Límites / riesgos pendientes

- Sin cifrado, copia externa, retención ni supervisión, un dump local no es estrategia suficiente contra pérdida/robo del equipo.
- Una prueba sintética demuestra el recorrido básico, no compatibilidad de toda la aplicación, restauración de volúmenes de imágenes ni consistencia con servicios activos.
- El Compose actual tiene una contraseña de ejemplo visible en `.env.example`; no reutilizarla con datos reales. Este runbook no modifica configuración ni valida secretos de producción.
- No se fijan RPO/RTO ni se realiza despliegue.
