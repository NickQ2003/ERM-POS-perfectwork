# Estado de la implementación — API (apps/api)

> Nota histórica de una entrega anterior: su alcance fue exclusivamente
> `apps/api`; el corte documental actual también actualiza los estados raíz.

## Corte actual — identidad/RBAC, catálogo e inventario (2026-11-30)

Este bloque describe el código inspeccionado en este corte. Las secciones
posteriores tituladas **Referencia histórica** preservan reportes anteriores y
no deben leerse como estado actual.

### Identidad/RBAC — PARCIAL

Hay login/logout/me con sesiones revocables y hash de token; seed CLI
idempotente de owner (`python -m app.modules.identity.seed_owner`); listado,
alta, edición y desactivación de usuarios, listado/alta/edición/eliminación de
roles, asignación/revocación de roles y alta/revocación de grants de permisos.
La desactivación/revocación protege el último owner mediante bloqueo. El seed
requiere `APP_DATABASE_URL`, `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD`, y no
promueve cuentas existentes que no sean owner.

Siguen pendientes el restablecimiento de contraseña y el enforcement contextual
de permisos de empresa/etapa para rutas que operan sobre esos recursos (las
asignaciones stage se rechazan). El rate limiting de login no está implementado:
hay parámetros de configuración y una migración para contadores, pero el handler
de login no los consulta. No declarar producción lista.

### Catálogo — PARCIAL

El código incluye productos, variantes, publicación y precios por empresa/canal,
consultas paginadas, alta de variante, cambio de publicación, consulta/alta de
precios y soft-delete de producto. Todas las rutas requieren owner global; no
hay autorización contextual por empresa. No se observó actualización general de
producto/variante, categorías, atributos, media ni reglas de personalización.
Dinero se maneja como Decimal y se serializa como texto.

### Catálogo — edición segura (Sprint 2, actualización)

- `PATCH /api/v1/catalog/products/{product_id}` acepta cambios parciales de
  `name`, `description`, `product_type` e `is_active`; campos desconocidos,
  valores vacíos para campos requeridos y payload vacío son rechazados.
- `PATCH /api/v1/catalog/variants/{variant_id}` acepta `sku`, `name` e
  `is_active`. SKU duplicado responde 409; el índice único global también
  conserva reservado el SKU de registros inactivos/eliminados.
- Activar una variante responde 409 si su producto padre está inactivo o
  eliminado. Reactivar un producto no reactiva automáticamente variantes ni
  publicaciones; se conserva esta política hasta acuerdo explícito (ADR-007).
- `DELETE /api/v1/catalog/variants/{variant_id}` realiza soft-delete. El
  `DELETE /api/v1/catalog/products/{product_id}` existente también inactiva
  variantes activas. Desactivar variante o producto retira publicaciones, sin
  borrar precios, variantes ni líneas históricas de pedidos. Reactivar producto
  no reactiva automáticamente sus variantes/publicaciones.
- Las cinco rutas mutables anteriores requieren owner global de sistema. PATCH
  responde el recurso actualizado; DELETE responde 204 y un recurso ya borrado
  responde 404.
- Evidencia PostgreSQL 16 efímera: `pytest -q` → 69 passed; incluye HTTP para
  PATCH, SKU que permanece ocupado tras soft-delete y persistencia del registro
  inactivo. Ruff, formato y mypy del router pasan. No verifica todavía la
  preservación de precios/publicaciones asociados en un caso HTTP específico.

### Inventario — PARCIAL

El ledger append-only y saldo físico permiten receipt/issue/adjustment, kardex,
disponibilidad y listas paginadas de titulares naturales y ubicaciones. Las
rutas requieren owner global. `reserved` y `available` son `null`: reservas,
liberaciones y expiraciones no están implementadas. Tampoco se infieren
transferencias ni consumo/devolución. La autorización contextual RBAC sigue
pendiente.

## Reportes de pruebas anteriores a cambios posteriores

Antes de los cambios posteriores reportados para este corte se informó una
ejecución de **54 pruebas backend** y **32 pruebas frontend** aprobadas. Son
reportes históricos, no una ejecución verificada en esta revisión ni evidencia
de que cubran el código actual. No se declara CI ejecutado ni se consideran
completadas otras tareas pendientes por esos conteos.

## Sprint 3 — Pedidos borrador (2026-11-30) — PARCIAL

- Migración reversible `0006_order_drafts`, posterior a `0005_login_rate_limits`,
  crea pedidos y líneas con FKs explícitas, `NUMERIC(18,6)` y checks que limitan
  este corte al estado `draft` y a cantidades positivas.
- `POST /api/v1/orders` exige actor autenticado owner global, empresa y canal
  explícitos, y líneas de variantes activas publicadas para esa empresa/canal.
  `GET /api/v1/orders?company_id=...` lista por empresa; `GET /api/v1/orders/{id}`
  consulta un pedido. El creador se conserva como `created_by`.
- No se almacenan precios, impuestos, totales ni snapshots inventados; no se
  alteran stock ni pagos. No se ofrece confirmación, cancelación, cumplimiento,
  ni promesa de que el borrador pueda convertirse a pedido confirmado.
- Verificación en PostgreSQL 16 descartable: test de API con cantidad Decimal,
  persistencia/consulta y ausencia de movimientos de inventario; suite completa
  `61 passed`. Ruff y mypy limpios. La prueba PG se ejecutó en una base de
  contenedor efímero `identity_test`, eliminado al terminar.
- Pendiente: autorización contextual, cliente/identidad comercial si se aprueba
  un contrato, reglas de precio e impuestos, snapshots confiables, reservas y
  transiciones/confirmación; no se infieren por este corte.

## Referencia histórica — Sprint 1 identidad/RBAC (prompt 02)

El estado y las brechas de esta sección corresponden al reporte previo; las
afirmaciones de pendiente no describen el código actual si contradicen el bloque
de corte actual situado arriba.

### Implementado

| Área | Estado | Evidencia |
|---|---|---|
| Parties, companies, locations, users, roles y permisos | ✅ Modelos/migración | `app/db/models.py`, `alembic/versions/0002_identity_rbac.py` |
| User-role, role-permission, overrides con auditor de cambios | ✅ Esquema | `permission_overrides.changed_by` |
| Hash de contraseña | ✅ Argon2id, parámetros fijados y mínimo 12 caracteres | `app/modules/identity/security.py` |
| Login/logout/me | ✅ Endpoints bearer; sesiones de 12h, token no persistido en claro y logout revocable | `app/modules/identity/router.py` |
| No filtrar password_hash/token_hash | ✅ Modelos fuera de respuestas públicas | `UserView`, `LoginResponse` |
| Seed seguro, administración CRUD, autorización por permiso/alcance | ❌ Pendiente | ver brechas abajo |

### Matriz de endpoints / permisos

| Método/ruta | Acceso | Respuesta esencial |
|---|---|---|
| `POST /api/v1/auth/login` | Público | `access_token`, `token_type`, `expires_at`, `user {id,email}` |
| `POST /api/v1/auth/logout` | Bearer vigente | `204`; revoca solo la sesión presentada |
| `GET /api/v1/auth/me` | Bearer vigente | `user {id,email}` |

Ejemplo de login: `{"email":"persona@ejemplo.test","password":"..."}`.
Las contraseñas se crean vía `hash_password`; aún no existe endpoint seguro de
creación de usuarios. No hay roles/permisos sembrados, por tanto todavía no hay
una matriz efectiva de permisos ni acceso administrativo funcional.

### Brechas explícitas (no inventadas)

- CRUD de usuarios/roles/asignaciones y enforcement 403 por recurso/acción no implementados.
- Seed CLI de owner no implementado: faltan mecanismo operativo/secretos y flujo administrativo.
- No se puede asegurar prevención de último-owner porque owner no es un rol sembrado y no hay mutaciones de usuarios/roles.
- Restablecimiento de contraseña: el sprint lo pide, pero no define canal/token/TTL; no se implementó un flujo inseguro improvisado.
- Alcance `stage` se almacena como etiqueta, pero catálogo/semántica de etapas está pendiente; no se inventaron empresas ni sedes iniciales.
- Sin pruebas con PostgreSQL real para la migración nueva ni pruebas de integración de login/sesión (no estaba configurada `TEST_DATABASE_URL`).

La fundación del prompt 01 queda descrita a continuación como referencia histórica.

## Referencia histórica — Sprint 1 Fundación (prompt 01) — COMPLETADO en ese corte

### Entregables

| Entregable | Estado | Evidencia |
|---|---|---|
| Backend `app/main.py` con app factory y lifespan | ✅ | `apps/api/app/main.py` |
| Configuración tipada por entorno | ✅ | `apps/api/app/core/config.py` (pydantic-settings, prefijo `APP_`) |
| Health y readiness | ✅ | `GET /health` → 200; `GET /ready` → 200 con BD, 503 sin BD |
| PostgreSQL + SQLAlchemy 2 + Alembic + esquema inicial | ✅ | `apps/api/app/db/`, `apps/api/alembic/` |
| Migración inicial reversible | ✅ | `0001_foundation`: upgrade/downgrade verificados contra PostgreSQL 16 |
| OpenAPI versionado | ✅ | `/api/v1`, `/openapi.json`, `/docs` |
| Manejo de errores consistente | ✅ | Envelope `{"error": {...}}` en `app/core/errors.py` |
| Logs estructurados + correlation ID | ✅ | `app/core/logging.py`, `app/core/middleware.py` |
| `.env.example` sin secretos | ✅ | `apps/api/.env.example` |
| Dockerfile | ✅ | Multi-stage, usuario no root, `HEALTHCHECK`, entrypoint con migraciones |
| Tests | ✅ | 18 tests (unitarios + integración) |
| README de instalación y troubleshooting | ✅ | `apps/api/README.md` |
| Docker Compose (db + api) | ✅ | `apps/api/docker-compose.yml` — verificado `up --build` desde cero |

### Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| Arranque desde cero documentado | ✅ | `apps/api/README.md` §2–§3 |
| Readiness falla si la base no está disponible | ✅ | Test `test_ready_fails_when_database_is_unreachable`; verificado en vivo (BD detenida → HTTP 503, recuperada → HTTP 200) |
| Sin secretos en el repositorio | ✅ | `.env` ignorado, solo `.env.example` con placeholders; `APP_DATABASE_URL` sin default y obligatoria en producción |
| Migraciones reproducibles | ✅ | `alembic upgrade head` / `downgrade base` / `upgrade head` ejecutados sobre PostgreSQL 16 |

### Pruebas mínimas del prompt

| Prueba | Estado | Ubicación |
|---|---|---|
| Arranque limpio | ✅ | `tests/test_startup.py` |
| Conectividad y health | ✅ | `tests/test_health.py`, `tests/test_ready.py` |
| Downgrade/upgrade Alembic | ✅ | `tests/test_migrations.py` (marcadas `integration`) |
| Lint y tipado | ✅ | `ruff check .`, `ruff format --check .`, `mypy app` — sin errores |

# Comandos ejecutados y resultados

```bash
# Suite completa (unitarias + integración con PostgreSQL 16 real)
pytest -q
# -> 18 passed

# Lint / formato / tipado
ruff check .            # -> All checks passed!
ruff format --check .   # -> 31 files already formatted
mypy app                # -> Success: no issues found in 20 source files

# Imagen y arranque (compose local de apps/api)
docker build -t agf-api:test .
docker compose up --build
# -> api: Up (healthy), db: Up (healthy)

# Migraciones sobre PostgreSQL
alembic upgrade head    # -> crea app_metadata, idempotency_keys
alembic downgrade base  # -> deja solo alembic_version
alembic upgrade head    # -> vuelve a crearlas

# Interoperabilidad con el compose raíz (sin modificarlo)
docker compose up -d db api
# -> /health HTTP 200, /ready HTTP 200, migraciones aplicadas
```

### Riesgos y supuestos

1. **Supuesto — esquema inicial mínimo:** la migración `0001_foundation` solo
   contiene tablas técnicas (`app_metadata`, `idempotency_keys`). No se inventó
   ningún modelo de negocio (`parties`, `companies`, `users`, etc.); ese es el
   objeto del prompt 02. Ver ADR-005.
2. **Riesgo — Python local:** el host de desarrollo tiene Python 3.9, por debajo
   del mínimo del proyecto (3.11+). Toda la verificación se ejecutó en
   contenedores `python:3.12-slim`, que es el mismo runtime del `Dockerfile`.
   Para desarrollo local se debe usar 3.11+.
3. **Riesgo — migraciones en el entrypoint:** el contenedor ejecuta
   `alembic upgrade head` al arrancar. Con varias réplicas esto puede generar
   carreras; en producción se recomienda `RUN_MIGRATIONS=false` y un job de
   migración único.
4. **Riesgo — log de detalle en readiness:** el campo `detail` expone el tipo de
   excepción (p. ej. `gaierror`), nunca credenciales ni mensajes del driver con
   la URL completa.
5. **Deuda técnica menor:** `uvicorn.access` duplica parte del log estructurado
   propio (`app.access`). Se conserva por compatibilidad con herramientas que
   esperan ese logger; se unificará en el sprint de observabilidad.
6. **Interoperabilidad con la raíz:** el `compose.yaml` raíz (gestionado por
   otro agente) inyecta `DATABASE_URL` sin prefijo `APP_` y usa
   `postgresql+psycopg://`. La API acepta ambas formas y reescribe el dialecto
   a `postgresql+asyncpg://`, por lo que no fue necesario modificar la raíz.
   Verificado levantando `db` + `api` con el compose raíz: `/health` → 200,
   `/ready` → 200 y migraciones aplicadas.

### Pendientes

- **Prompt 02 (identidad/RBAC):** `parties`, `companies`, `locations`, `users`,
  `roles`, `permissions`, Argon2id, sesiones, `/auth/login`, `/auth/me`, seed
  idempotente del owner.
- **Prompt 13 (arquitectura DB):** ERD completo, diccionario de datos, invariantes
  y consultas de ejemplo; los modelos de dominio se conectarán a las tablas
  existentes.
- **Fuera de `apps/api` (no tocado en esta entrega):** Docker Compose raíz con
  `db`/`api`/`frontend`, CI, frontend React TS, `docs/decisiones.md` y
  `docs/estado.md` en la raíz, `README.md` raíz.
- **CI:** falta el workflow de GitHub Actions (lint, formato, tests, migraciones
  en base efímera). El scope de esta sesión lo excluye; los comandos que
  debería ejecutar están documentados en `apps/api/README.md` §7.
# Estado identidad/RBAC

Parcial: login mantiene sesiones revocables; se agregó enforcement RBAC para endpoints protegidos,
listado/creación mínima de usuarios y roles, y bootstrap CLI idempotente de owner. Email se
normaliza en login/seed/alta; hashes Argon2 malformados fallan como credenciales inválidas.

Pendiente obligatorio: rate limiting distribuido del login; CRUD completo y asignación segura de
roles/permisos; desactivación con bloqueo transaccional del último owner; pruebas HTTP con
PostgreSQL para expiración/revocación y alcance multiempresa. No declarar producción lista.

## Sprint 2 — Catálogo inicial (2026-11-30) — PARCIAL

Este corte de catálogo sigue describiendo el primer incremento; para el alcance
actual de endpoints, consultar también **Catálogo — PARCIAL** al inicio. Las
pruebas citadas abajo son reportes de ese corte, no resultados de la revisión
actual.

- Migración reversible `0003_catalog`: productos (soft-delete), variantes con SKU global único,
  publicación por variante/empresa/canal y precios vigentes por empresa/canal en `NUMERIC(12,2)`.
- Endpoints `/api/v1/catalog`: alta/listado paginado y filtro de producto, alta de variante, cambio
  de publicación, alta/consulta de precios y soft-delete. Todas las rutas exigen owner global.
- Contratos: `POST /products` `{name, description?, product_type}`;
  `GET /products?page=1&page_size=20&search=...` `{data, page, page_size, total}`;
  `POST /products/{id}/variants` `{sku, name}`; `PUT /variants/{id}/publication`
  `{company_id, channel, is_published}`; `POST /variants/{id}/prices`
  `{company_id, channel, amount, valid_from?, valid_to?}`; `GET /variants/{id}/prices?company_id=...`.
  Canales admitidos: `pos`, `perfectwork_web`, `supercupos_web`; precio negativo y vigencia
  inválida son rechazados. Dinero se serializa como string decimal, nunca float.
- Prueba PostgreSQL 16 efímero: unicidad SKU y precios distintos por compañía en el mismo canal;
  migración upgrade/downgrade/upgrade. Verificación: 43 tests passed; Ruff limpio.
- Brechas: CRUD de actualización completa de producto/variante, categorías, atributos y media,
  auditoría explícita de todas las mutaciones, solapamiento de períodos de precio, filtros avanzados,
  autorización contextual por empresa y UI quedan pendientes. No se implementó upload/URLs firmadas,
ni reglas de personalización.

## Sprint 2 — Inventario inicial (2026-11-30) — PARCIAL

Este corte de inventario sigue describiendo el primer incremento; para listas de
referencia y rutas actuales, consultar también **Inventario — PARCIAL** al
inicio. Las pruebas citadas abajo son reportes de ese corte.

- Migración reversible `0004_inventory` después de `0003_catalog`: saldo físico
  por party natural/variante/ubicación y ledger `NUMERIC(18,6)` con append-only
  impuesto por PostgreSQL. FK restringidas, claves e índices explícitos.
- API `/api/v1/inventory`: `POST /movements` acepta receipt/issue/adjustment,
  motivo e idempotency key; `GET /availability` reporta físico y expresa
  `reserved`/`available` como `null` mientras no exista contabilidad de reservas;
  `GET /kardex` ordena por fecha descendente con UUID descendente como desempate
  determinista (no representa orden causal cuando las fechas coinciden).
  Todas las rutas exigen owner global de sistema.
- Concurrencia: advisory locks transaccionales de stock e idempotency key,
  seguido de `SELECT FOR UPDATE` del saldo; se rechazan saldos negativos.
- Verificado en PostgreSQL 16 efímero dedicado: migración downgrade/upgrade,
  reintento idempotente solo para el actor original (otro actor recibe 409) y
  conflicto por reutilización distinta, titular natural, permiso owner global,
  concurrencia de salidas y primer uso sobre saldo inexistente, y trigger append-only.
- Suite API: 34 passed, 17 skipped; los skips son las integraciones que requieren
  `TEST_DATABASE_URL` de identidad/catálogo. Ruff y mypy del módulo de inventario
  pasan. No se ejecutaron tests contra recursos PostgreSQL existentes.
- Faltan reservas/liberaciones y expiración, transferencias, consumo/devolución,
  permisos diferenciados/auditoría de ajustes, administración de ubicaciones y
  UI. No se infieren reglas
  pendientes de pipeline, precios ni órdenes multiproducto.
# Estado Sprint 4 — base de plantillas

- Implementado: endpoints autenticados para crear/listar/consultar plantillas y agregar/listar/consultar snapshots versionados; validación estructural de claves y referencias de transiciones; bloqueo PostgreSQL de UPDATE/DELETE en versiones.
- Migración `0007_workflow_templates` encadenada a `0006_order_drafts`.
- Limitación deliberada: no hay ejecución/activación ni etapas de negocio; no se generan órdenes de producción ni se interactúa con pedidos o inventario.
- Pendiente: prueba integral sobre PostgreSQL efímero y los entregables operativos del sprint cuando exista la tabla aprobada de pipelines.

## Sprint 4 — BOM/recetas (corte seguro)

- Implementado `0008_immutable_bom`, posterior a `0007_workflow_templates`:
  definiciones por variante, versiones numeradas inmutables, componentes con
  variante, cantidad decimal y unidad explícitas. No se añadieron datos iniciales.
- `POST /api/v1/bom/variants/{variant_id}/versions` crea una versión;
  `GET /api/v1/bom/variants/{variant_id}` consulta definición;
  `GET /api/v1/bom/versions/{version_id}` consulta snapshot;
  `POST /api/v1/bom/versions/{version_id}/calculate` recibe `{"quantity":"2.5"}`
  y devuelve cantidades teóricas requeridas. Todas las rutas requieren owner
  global de sistema.
- Ejemplo de creación: `{"components":[{"variant_id":"<uuid>",
  "quantity":"0.125","unit":"m"}]}`; simulación para `2.5` devuelve
  `required_quantity: "0.3125000"` para ese componente. La cantidad se conserva
  como Decimal y puede serializarse con escala de multiplicación.
- La simulación usa Decimal, no consulta disponibilidad ni modifica inventario.
  No estima conversión de unidades, merma, precio ni costo; no crea reserva,
  consumo, orden ni faltantes.
- Pendiente/dependencia: pipeline productivo todavía no aprobado; antes de
  reservar/consumir se requiere contrato de integración, titularidad natural,
  reglas de unidad/conversión/merma y transacción/idempotencia con el servicio
  de inventario. El endpoint teórico no debe usarse como promesa de stock.
- Verificación en PostgreSQL 16 efímero dedicado `identity_test`: migración
  reversible, endpoints autenticados, cálculo Decimal e inmutabilidad; suite
  backend `74 passed`. `ruff check .`, `ruff format --check .` y `mypy app`
  pasan. Una advertencia externa de deprecación de Starlette/AnyIO permanece.

## Sprint 3 — Sesiones de caja declarativas (2026-11-30) — BASE LIMITADA

- Migración reversible `0009_cash_sessions` posterior a `0008_immutable_bom`.
  Guarda empresa, importe declarado de apertura/cierre `NUMERIC(18,2)`,
  timestamps timezone-aware y actor de cada registro.
- `POST /api/v1/cash/sessions` abre por empresa; `POST
  /api/v1/cash/sessions/{id}/close` registra cierre. Solo owner global de sistema
  puede operar. Empresas inexistentes responden 404.
- Aperturas concurrentes se serializan bloqueando la empresa; índice único
  parcial respalda una sesión abierta por empresa. Cierre bloquea la sesión y
  rechaza el segundo cierre.
- No se fijan reglas para importes negativos, fondo inicial, arqueo o descuadres;
  no se calcula diferencia. No se implementan pagos, movimientos monetarios,
  conciliación, permisos de cajero ni acceso contextual por empresa.
- PostgreSQL 16 efímero dedicado: las 3 pruebas de API/concurrencia pasan; se
  verificó `downgrade 0008_immutable_bom` y `upgrade head`. Ruff y mypy pasan;
  pytest conserva una advertencia externa de deprecación Starlette/AnyIO.
- No se debe apuntar las pruebas a una base compartida; la fixture requiere el
  nombre `identity_test` y elimina únicamente los registros propios.
