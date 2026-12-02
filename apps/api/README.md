# AdminGranFormato API

Backend FastAPI del monorepo AdminGranFormato (PerfectWork / Supercupos).

Este directorio contiene **solo** la API. El frontend, Docker Compose raíz y CI
viven fuera de `apps/api` y no se modifican desde aquí.

---

## 1. Requisitos

| Componente | Versión |
|---|---|
| Python | 3.11+ (el `Dockerfile` usa 3.12) |
| PostgreSQL | 16 (producción y pruebas de integración) |
| Docker / Docker Compose | v2 |

## 2. Arranque rápido con Docker (recomendado)

```bash
cd apps/api
cp .env.example .env          # opcional: ajusta credenciales y logs
docker compose up --build
```

Este compose de la API usa valores locales por defecto y su `.env` local; no es
el Compose raíz. En producción, configura los secretos y la base de datos en el
entorno de despliegue: no uses defaults ni placeholders de desarrollo. El
arranque aplica migraciones, pero no crea usuarios ni un owner.

Resultado esperado:

```bash
curl http://localhost:8000/health
# {"status":"ok","service":"AdminGranFormato API","version":"0.1.0",...}

curl -i http://localhost:8000/ready
# HTTP/1.1 200 OK
# {"status":"ready",...,"checks":{"database":{"status":"ok","latency_ms":2.1,...}}}
```

El entrypoint del contenedor ejecuta `alembic upgrade head` antes de levantar
Uvicorn, por lo que una base vacía queda migrada automáticamente. Para usar
otro puerto: `POSTGRES_PORT=55433 API_PORT=8001 docker compose up --build`.

## 3. Arranque local sin Docker

```bash
cd apps/api
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt

cp .env.example .env
# Edita APP_DATABASE_URL con tus credenciales (no subas el .env)

alembic upgrade head
uvicorn app.main:app --reload
```

## 4. Variables de entorno

Todas llevan prefijo `APP_` y se leen de `.env` (no versionado) o del entorno.
Ver `.env.example` para la lista completa. Las essentials:

| Variable | Default | Descripción |
|---|---|---|
| `APP_ENVIRONMENT` | `development` | `development` \| `test` \| `staging` \| `production` |
| `APP_DATABASE_URL` | *(sin default)* | URL SQLAlchemy async: `postgresql+asyncpg://user:pass@host:5432/db` |
| `APP_API_V1_PREFIX` | `/api/v1` | Prefijo de la API versionada |
| `APP_LOG_LEVEL` | `INFO` | Nivel de logging |
| `APP_LOG_FORMAT` | `json` | `json` (producción) \| `console` (local) |
| `APP_DATABASE_POOL_SIZE` | `5` | Conexiones del pool |
| `APP_DATABASE_CONNECT_TIMEOUT_SECONDS` | `5` | Timeout de conexión PostgreSQL |
| `APP_READINESS_TIMEOUT_SECONDS` | `2` | Budget del probe de readiness |
| `APP_LOGIN_RATE_LIMIT_WINDOW_SECONDS` | `900` | Duración de la ventana de conteo por cuenta e IP |
| `APP_LOGIN_RATE_LIMIT_ACCOUNT_ATTEMPTS` | `10` | Intentos por cuenta y ventana |
| `APP_LOGIN_RATE_LIMIT_IP_ATTEMPTS` | `100` | Intentos por IP de conexión y ventana |
| `APP_LOGIN_RATE_LIMIT_SECRET` | *(sin default)* | Clave HMAC dedicada (mínimo 32 caracteres); obligatoria en producción |

El límite usa contadores compartidos en PostgreSQL y falla cerrado si el almacén
no está disponible. La IP se toma del peer de conexión (`request.client.host`),
no de `X-Forwarded-For`, `Forwarded` ni otros headers controlables por el cliente.
Detrás de un proxy todos los clientes podrían compartir la IP del proxy; no se
confía en headers reenviados. Solo se debe habilitar ese mecanismo si el despliegue
añade una lista explícita de proxies confiables, limpia headers entrantes y valida
la cadena. Los contadores guardan HMACs con la clave independiente
`APP_LOGIN_RATE_LIMIT_SECRET`, no emails o IPs en claro. La clave no se persiste
ni se incluye en logs; las filas expiradas se eliminan al recibir tráfico.

En desarrollo usa el placeholder de `.env.example` solo localmente; no lo uses
en producción. Genera una clave aleatoria independiente (por ejemplo con
`python -c 'import secrets; print(secrets.token_urlsafe(48))'`) y distribuye la
misma clave por el gestor de secretos a todas las instancias. Para rotarla,
despliega coordinadamente la nueva clave a todas: los hashes anteriores dejarán
de coincidir y los contadores activos se reiniciarán de forma efectiva. No hace
falta borrar filas expirables; considera rotar durante baja actividad.

> **Sin secretos en el repositorio.** `.env` está en `.gitignore`; solo se
> versiona `.env.example` con placeholders. En `production` la API **falla al
> arrancar** si `APP_DATABASE_URL` o `APP_LOGIN_RATE_LIMIT_SECRET` no están
> definidas.

### Bootstrap del owner

El owner inicial se crea explícitamente, después de configurar `APP_DATABASE_URL`
contra la base deseada. El comando requiere `APP_OWNER_EMAIL` y
`APP_OWNER_PASSWORD`, es idempotente y no eleva una cuenta existente que no sea
owner:

```bash
APP_OWNER_EMAIL='owner@example.invalid' APP_OWNER_PASSWORD='use-a-private-password' \
  python -m app.modules.identity.seed_owner
```

Los valores del ejemplo son marcadores, no credenciales de uso; proporciona
credenciales privadas localmente o mediante un gestor de secretos y no las
guardes en el repositorio.

## 5. Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/health` | Liveness. `200` mientras el proceso pueda atender. No toca la base de datos. |
| `GET` | `/ready` | Readiness. `200` solo si PostgreSQL responde; `503` si no. |
| `GET` | `/api/v1/service-info` | Metadatos de la API. |
| `POST/GET` | `/api/v1/catalog/products/{product_id}/media` | Subir/listar imágenes administrativas JPEG o PNG (owner global). |
| `GET` | `/api/v1/catalog/products/{product_id}/media/{media_id}/content` | Leer bytes privados de una imagen (owner global, `no-store`). |
| `DELETE` | `/api/v1/catalog/products/{product_id}/media/{media_id}` | Baja lógica de una imagen (owner global). |
| `POST/GET` | `/api/v1/workflow-templates` | Crear/listar definiciones de workflows (owner global). |
| `GET` | `/api/v1/workflow-templates/{id}` | Consultar una plantilla. |
| `POST/GET` | `/api/v1/workflow-templates/{id}/versions` | Agregar versión inmutable/listar snapshots. |
| `GET` | `/api/v1/workflow-templates/{id}/versions/{n}` | Consultar snapshot de una versión. |
| `GET` | `/docs` | Swagger UI. |
| `GET` | `/openapi.json` | Contrato OpenAPI. |

Las operaciones mutables de `POST /api/v1/orders` y de apertura/cierre de
sesiones (`POST /api/v1/cash/sessions` y
`POST /api/v1/cash/sessions/{id}/close`) requieren `Idempotency-Key` (1–255
caracteres). Reutilizar la clave con la misma operación/actor y contenido puede
reproducir la respuesta; usarla con otro contenido o actor entra en conflicto.
Inventario recibe `idempotency_key` en el cuerpo, no en ese header.

Las imágenes administrativas aceptan únicamente bodies crudos `image/jpeg` o
`image/png` de hasta 5 MiB. La API decodifica y re-encodea cada imagen antes de
guardarla, y persiste los bytes en `bytea` de PostgreSQL con una restricción de
tamaño. No se generan URLs públicas. Este almacenamiento es para el corte demo;
el uso de object storage y URLs firmadas en producción queda pendiente.

El contexto de permisos no se aplica de forma general a todos los recursos: las
rutas de caja de escritura y varias rutas de negocio exigen owner global. En
caja, solo el listado consulta permiso `cash:read` en el `company_id` pedido;
esto no constituye RBAC contextual completo para las demás operaciones.

Las sesiones de caja son declarativas: se permite como máximo una sesión abierta
por empresa, y los importes de apertura/cierre aceptan hasta 18 dígitos con 2
decimales. No registran movimientos, pagos ni conciliación; el cierre solo guarda
el importe declarado. La consulta lista hasta 100 por página (default 50).

### Ejemplos

```bash
$ curl -i http://localhost:8000/health
HTTP/1.1 200 OK
x-correlation-id: 9e7d63310809474d8f869f63905cae6b
content-type: application/json

{"status":"ok","service":"AdminGranFormato API","version":"0.1.0","environment":"development","timestamp":"2026-11-29T20:00:00.000000Z"}
```

```bash
$ curl -i http://localhost:8000/ready
HTTP/1.1 503 Service Unavailable
x-correlation-id: 84d83c8fbbac4cae89d9bee8f2c0b475

{"status":"not_ready","service":"AdminGranFormato API","version":"0.1.0","environment":"development","checks":{"database":{"status":"error","latency_ms":32.9,"detail":"gaierror"}},"timestamp":"2026-11-29T20:00:01.000000Z"}
```

```bash
$ curl -i http://localhost:8000/api/v1/service-info
HTTP/1.1 200 OK

{"name":"AdminGranFormato API","version":"0.1.0","environment":"development","api_version":"v1"}
```

Las rutas de workflows requieren `Authorization: Bearer <token>` de un owner
global del sistema. No contienen etapas productivas predefinidas ni activan
transiciones. Ejemplo de definición ficticia proporcionada por el cliente:

```bash
curl -X POST http://localhost:8000/api/v1/workflow-templates \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"name":"Ejemplo de cliente","description":"No es un pipeline productivo"}'

curl -X POST http://localhost:8000/api/v1/workflow-templates/<id>/versions \
  -H 'Authorization: Bearer <token>' -H 'Content-Type: application/json' \
  -d '{"steps":[{"key":"inicio","name":"Inicio"},{"key":"fin","name":"Fin"}],"transitions":[{"from_step":"inicio","to_step":"fin"}]}'
```

La respuesta de versión incluye `id`, `template_id`, `version` (secuencial),
`definition`, `created_by` y `created_at`. Agregar otra versión no modifica las
anteriores; el esquema también rechaza UPDATE/DELETE SQL sobre snapshots.

### Manejo de errores

Todos los errores usan el mismo envelope:

```json
{
  "error": {
    "code": "not_found",
    "message": "Not Found",
    "details": {},
    "status_code": 404,
    "correlation_id": "84d83c8fbbac4cae89d9bee8f2c0b475"
  }
}
```

Códigos: `bad_request`, `unauthorized`, `forbidden`, `not_found`,
`method_not_allowed`, `conflict`, `validation_error`, `too_many_requests`,
`service_unavailable`, `internal_server_error`.

### Correlation ID y logs

- Todo request recibe un `X-Correlation-ID` (se reutiliza el entrante si es
  válido) y se devuelve en la respuesta.
- Los logs son JSON (una línea por evento) e incluyen `correlation_id`,
  `http_method`, `path`, `status_code` y `duration_ms`.
- No se registran contraseñas ni datos sensibles.

## 6. Migraciones (Alembic)

```bash
# Aplicar
alembic upgrade head

# Crear una migración (después de modificar app/db/models.py)
alembic revision --autogenerate -m "descripcion"

# Rollback
alembic downgrade -1     # una versión atrás
alembic downgrade base   # deshace todo
```

El estado vive en la tabla `alembic_version`. La migración `0001_foundation`
es reversible y crea `app_metadata` e `idempotency_keys`.

> **Rollback en producción:** `alembic downgrade` borra datos. Haz backup antes
> y preferible ejecuta el rollback en un entorno espejo primero.

## 7. Tests, lint y tipado

```bash
# Suite completa (unitarias + integración con PostgreSQL real)
pytest -q

# Solo unitarias (la integración se omite sin TEST_DATABASE_URL)
pytest -q -m "not integration"

# Integración destructiva: usa exclusivamente el runner con PostgreSQL efímero propio
python scripts/test_suite_docker.py

# Calidad
ruff check .
ruff format --check .
mypy app
```

Los tests de integración y migraciones pueden borrar datos. Si se configura
`TEST_DATABASE_URL`, pytest exige además `ALLOW_DESTRUCTIVE_TEST_DB=1` y que la
base se llame exactamente `identity_test`. El nombre y el opt-in son guardias
contra errores operativos, **no prueban que la base sea efímera o esté aislada**.
No ejecutes estos tests ni migraciones de prueba contra una base real, compartida
o con datos que deban conservarse. Solo los runners/servicios que crean una BD
efímera propia deben establecer ese opt-in; el runner Docker genérico no lo hace.

Si no tienes Python 3.11+ en el host, `scripts/run_tests_docker.py` ejecuta la
suite dentro de un contenedor `python:3.12-slim`:

```bash
python3 scripts/run_tests_docker.py
```

## 8. Estructura

```
apps/api/
├── app/
│   ├── main.py              # app factory + lifespan (engine, session factory)
│   ├── api/v1/              # routers versionados
│   ├── core/                # config, logging, correlation, errors, middleware
│   ├── db/                  # Base, modelos, engine, sesiones
│   └── modules/health/      # router -> service -> schemas (health/ready)
├── alembic/                 # entorno y versiones de migración
├── tests/                   # pytest
├── Dockerfile
├── docker-compose.yml       # compose local de la API (db + api)
├── docker-entrypoint.sh     # migraciones + arranque
└── pyproject.toml           # deps, ruff, mypy, pytest
```

La arquitectura es un monolito modular: `router -> service -> domain ->
repository`. Cada módulo de negocio se añaden bajo `app/modules/<nombre>/` y su
router se registra en `app/api/v1/router.py`.

### Verificación de contraseña en login

Cuando el correo no corresponde a una cuenta activa, el login verifica la
contraseña recibida contra un hash Argon2id dummy fijo y válido. Esto evita el
cortocircuito de CPU para esos casos; no genera hashes por petición ni almacena
la contraseña dummy. Las respuestas de autenticación fallida son genéricas y el
rate limiting y el bloqueo de usuarios existentes se conservan. Esto **no**
garantiza tiempos constantes: diferencias en consultas, red, carga y otros
componentes todavía pueden ser observables.

## 9. Troubleshooting

| Síntoma | Causa probable | Solución |
|---|---|---|
| `ValidationError: APP_DATABASE_URL is required when APP_ENVIRONMENT=production` | Falta la URL de base de datos en producción | Define `APP_DATABASE_URL` en el entorno |
| `/ready` devuelve `503` con `detail: gaierror` | Host de PostgreSQL no resoluble | Revisa `APP_DATABASE_URL` y la red de Docker |
| `/ready` devuelve `503` con `detail: ConnectionRefusedError` | PostgreSQL caído o puerto incorrecto | `docker compose ps` / `pg_isready` |
| El contenedor reinicia en loop | Migración fallida | `docker compose logs api` — revisa permisos del usuario `app` sobre `/app` |
| `alembic upgrade head` falla con `Can't locate revision` | Migraciones aplicadas a una base distinta | `alembic current` y `alembic history` |
| `ValidationError: error parsing value for field ...` | Variable de entorno mal formada | Compara con `.env.example` |

## 10. Pendientes (siguientes sprints)

- Completar autenticación/RBAC: existen login/logout/me y administración básica, pero siguen pendientes restablecimiento de contraseña y autorización contextual completa.
- Completar autorización contextual por empresa/etapa; hoy varias rutas requieren owner global.
- Confirmación de pedidos, reservas, pagos, operaciones completas de caja, pipelines productivos y nómina.
- Instrumentación de métricas/tracing (Sprint 6).
