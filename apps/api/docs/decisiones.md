# Decisiones de arquitectura (ADR) — AdminGranFormato API

> Este archivo vive en `apps/api/` porque el trabajo de esta entrega está
> limitado a ese directorio. Cuando se integre en el monorepo, puede fusionarse
> con el `docs/decisiones.md` raíz sin duplicar contenido.

## Estado

| ADR | Título | Estado | Fecha |
|---|---|---|---|
| ADR-001 | FastAPI + SQLAlchemy 2 async + Alembic | Aceptada | 2026-11-29 |
| ADR-002 | Configuración tipada por entorno con prefijo `APP_` | Aceptada | 2026-11-29 |
| ADR-003 | Health y readiness fuera del prefijo versionado | Aceptada | 2026-11-29 |
| ADR-004 | Envelope único de errores + correlation ID | Aceptada | 2026-11-29 |
| ADR-005 | Esquema inicial limitado a tablas técnicas | Aceptada | 2026-11-29 |
| ADR-006 | Identidad, Argon2id y sesiones opacas | Aceptada | 2026-11-29 |
| ADR-007 | Catálogo inicial y precios solo para owner global | Aceptada | 2026-11-30 |
| ADR-008 | Ledger y saldos conservadores de inventario | Aceptada | 2026-11-30 |
| ADR-009 | Pedidos borrador sin efectos comerciales | Aceptada para el primer corte | 2026-11-30 |
| ADR-010 | BOM inmutable y cálculo teórico aislado | Aceptada para este corte | 2026-11-30 |
| ADR-011 | Sesiones de caja declarativas, sin movimientos | Aceptada para este corte | 2026-11-30 |
| ADR-012 | Alta inicial de entidades y auditoría append-only | Aceptada | 2026-11-30 |

---

## ADR-012 — Alta inicial de entidades y auditoría append-only

**Estado:** Aceptada

- La unicidad de compañías y ubicaciones (por alcance) la garantizan índices
  únicos PostgreSQL sobre `lower(name)`. La consulta previa solo mejora la
  respuesta habitual; no sustituye la restricción ante concurrencia. El handler
  hace las escrituras de entidad y auditoría dentro de un savepoint y convierte
  fallos de integridad a HTTP 409 genérico, sin filtrar datos del conflicto ni
  dejar la sesión externa en estado abortado.
- La normalización de consulta usa `str.lower()`, no `casefold()`: este último
  aplica equivalencias Unicode más amplias que `lower()` de PostgreSQL y no
  representa la semántica de los índices. No se afirma equivalencia Unicode
  general: el índice y su collation PostgreSQL son la autoridad final.
- `entity_creation_audit` impide UPDATE y DELETE con trigger. Es una protección
  append-only dentro del uso normal de DML; no protege contra `TRUNCATE`, que no
  dispara triggers por fila, ni contra roles privilegiados que alteren/eliminar
  triggers o esquema. Los roles de aplicación no deben recibir esos privilegios;
  la protección contra administradores/operadores privilegiados requiere
  controles externos y auditoría de infraestructura.

---

## ADR-008 — Ledger y saldos conservadores de inventario

**Estado:** Aceptada para el primer corte

- `inventory_movements` es append-only mediante trigger PostgreSQL; cada registro
  captura propietario, variante, ubicación, cantidad, saldo resultante, motivo,
  actor e idempotency key.
- El propietario debe existir en `parties` con `party_type='natural_person'`;
  esta cadena es la convención aplicada en este corte, ya que la tabla existente
  no tenía enum/check de tipos.
- `inventory_balances` es saldo físico materializado. Se actualiza en la misma
  transacción que el ledger; `NUMERIC(18,6)` evita floats y el CHECK prohíbe
  negativos. Advisory transaction locks serializan claves stock e idempotencia,
  incluido el primer alta de saldo sin fila existente.
- Reintento con misma idempotency key y fingerprint retorna el movimiento;
  reutilización con contenido diferente responde 409.
- Solo el rol de sistema `owner` con alcance global accede inicialmente; RBAC
  granular de inventario queda reservado hasta completar el diseño de permisos.
- Reservas, vencimientos, transferencias, consumo/devolución y stock reservado
  no se implementan: no hay reglas suficientes para definir sus transiciones.

---

## ADR-009 — Pedidos borrador sin efectos comerciales

**Estado:** Aceptada para el primer corte

- `0006_order_drafts` sigue a `0005_login_rate_limits`; un pedido exige empresa
  y canal explícitos, actor autenticado y al menos una línea con variante y
  cantidad `NUMERIC(18,6)`. La línea solo admite variante activa, producto activo
  y publicación vigente para esa combinación empresa/canal.
- Solo se crean pedidos en estado `draft`; la restricción de base de datos
  impide escribir otros estados en este corte. Lectura individual y listado por
  empresa también requieren owner global de sistema mientras no exista RBAC
  contextual seguro.
- No se guardan precio, impuesto, total ni snapshots de atributos, y no se
  resuelve precio desde catálogo. Creación/lectura no modifica inventario ni
  pagos. Confirmación y transiciones quedan fuera hasta contar con reglas
  aprobadas de pipeline, precios y reservas.

---

## ADR-001 — FastAPI + SQLAlchemy 2 async + Alembic

**Estado:** Aceptada

**Contexto:** El stack fijado por el proyecto es FastAPI + Python, SQLAlchemy 2,
Alembic y PostgreSQL. La API debe soportar transacciones y concurrencia
razonable sin bloquear el event loop.

**Decisión:**
- FastAPI con *app factory* (`create_app()`) para poder construir instancias con
  configuración distinta en tests.
- SQLAlchemy 2 en modo **async** (`async_sessionmaker`, `create_async_engine`)
  con driver `asyncpg`.
- Alembic como única fuente de verdad del esquema; los modelos ORM no crean
  tablas por sí mismos (`create_all` no se usa en ningún punto de arranque).
- `get_session`dependency hace `commit` en éxito y `rollback` en excepción, de
  modo que las operaciones críticas quedan transaccionales por defecto.

**Consecuencias:**
- `pip install` es asíncrono; los handlers de FastAPI deben ser `async def`
  cuando usan la sesión.
- El pool se configura por entorno (`APP_DATABASE_POOL_SIZE`,
  `APP_DATABASE_MAX_OVERFLOW`, `APP_DATABASE_POOL_RECYCLE_SECONDS`).
- `alembic/env.py` soporta ejecución offline y online, y funciona tanto desde
  la CLI como desde dentro de un event loop en curso (tests).

**Alternativas descartadas:**
- SQLAlchemy síncrono: bloquea el event loop en consultas de larga duración.
- `metadata.create_all()` en el arranque: genera drift silencioso entre modelos
  y esquema real.

---

## ADR-002 — Configuración tipada por entorno con prefijo `APP_`

**Estado:** Aceptada

**Contexto:** "Configuración por entorno, secretos fuera del repositorio" es una
regla transversal del proyecto.

**Decisión:**
- `pydantic-settings` con `Settings` tipada y prefijo `APP_`.
- `.env` (ignorado por git) + variables de entorno; `.env.example` versionado
  con placeholders.
- `APP_DATABASE_URL` **no tiene default**: el proceso arranca sin base para
  que `/health` siga respondiendo y `/ready` reporte `not_ready`. En
  `APP_ENVIRONMENT=production` la URL es obligatoria y la app falla al iniciar
  (fail-fast) en lugar de arrancar en un estado degradado silencioso.
- Las listas (`APP_CORS_ALLOW_ORIGINS`, `APP_TRUSTED_HOSTS`) se parsean como
  CSV mediante `NoDecode`, no como JSON.

**Consecuencias:**
- Los secretos nunca se escriben en el repositorio ni en los logs.
- Un descuido de configuración se detecta en el arranque (producción) o en el
  primer `/ready` (desarrollo).
- `DATABASE_URL` (sin prefijo) también se acepta, porque el `compose.yaml` de
  la raíz del monorepo inyecta ese nombre. Cualquier dialecto PostgreSQL
  (`postgresql://`, `postgres://`, `postgresql+psycopg://`) se reescribe a
  `postgresql+asyncpg://`. Si `APP_DATABASE_URL` y `DATABASE_URL` están ambas
  presentes, gana `APP_DATABASE_URL`.

---

## ADR-003 — Health y readiness fuera del prefijo versionado

**Estado:** Aceptada

**Contexto:** El criterio de aceptación exige `GET /health` y `GET /ready`.
Los orquestadores (Docker, Kubernetes, balanceadores) esperan rutas estables
que no cambien con la versionado de la API de negocio.

**Decisión:**
- `/health` y `/ready` cuelgan de la raíz, sin prefijo.
- `/api/v1` queda reservado para endpoints de negocio versionados.
- `/health` es liveness puro: no consulta la base de datos, por lo que un fallo
  de PostgreSQL no reinicia el proceso.
- `/ready` es la comprobación de dependencias: ejecuta `SELECT 1` contra
  PostgreSQL y devuelve `503` si falla o si la base no está configurada.
- El `HEALTHCHECK` del `Dockerfile` usa `/health` (liveness). El healthcheck de
  Compose para el servicio `api` puede usar `/ready` si se quiere exigir la
  dependencia de base de datos.

**Consecuencias:**
- Un incidente de base de datos saca el contenedor de rotación sin matarlo.
- Los clientes de negocio siempre hablan con `/api/v1`.

---

## ADR-004 — Envelope único de errores + correlation ID

**Estado:** Aceptada

**Contexto:** El prompt exige "manejo de errores consistente" y "correlation ID".

**Decisión:**
- Todo error se serializa como:
  `{"error": {"code", "message", "details", "status_code", "correlation_id"}}`.
- Se registran handlers para `AppError` (errores de dominio), `HTTPException`,
  `RequestValidationError` y `Exception` ( unforeseen → `500` sin filtrar
  detalles internos al cliente; el traceback queda solo en el log).
- `CorrelationIdMiddleware` genera o reutiliza el `X-Correlation-ID` entrante
  (solo si cumple `[A-Za-z0-9._-]{1,128}`), lo devuelve en la respuesta y lo
  inyecta en todos los logs mediante `ContextVar`.
- Logs estructurados JSON (una línea por evento) con `timestamp`, `level`,
  `logger`, `message`, `correlation_id` y campos extra (`http_method`, `path`,
  `status_code`, `duration_ms`).

**Consecuencias:**
- El cliente parsea errores con una sola estrategia.
- No se registran contraseñas ni datos sensibles: los payloads de request no se
  loguean.

---

## ADR-005 — Esquema inicial limitado a tablas técnicas

**Estado:** Aceptada

**Contexto:** El prompt pide "PostgreSQL y SQLAlchemy 2 con Alembic y esquema
inicial", pero el modelo de negocio (parties, companies, usuarios, productos)
pertenece a los prompts 02 y 13. El contexto de negocio prohíbe inventar reglas
que no estén aprobadas.

**Decisión:**
- La migración `0001_foundation` crea solo dos tablas **técnicas**, sin
  semántica de negocio:
  - `app_metadata`: metadatos del despliegue (servicio, versión de esquema).
  - `idempotency_keys`: registro de idempotencia para operaciones críticas
    (constraint único en `(scope, idempotency_key)`), requerido por las reglas
    transversales del proyecto ("operaciones críticas transaccionales ...
    idempotencia").
- Convenciones transversales fijadas desde el inicio: PK interno `UUID`,
  `TIMESTAMPTZ` para todos los timestamps, `NUMERIC/Decimal` para dinero y
  cantidades (aún sin tablas de dinero), naming convention determinista para
  constraints e índices.
- Los modelos de dominio (parties, companies, locations, users, roles,
  permissions) se añaden en el sprint de identidad/RBAC (prompt 02) y el ERD
  completo en el prompt 13.

**Consecuencias:**
- La migración es totalmente reversible (`downgrade base` deja la base vacía).
- No se congela ningún modelo de negocio sin aprobación.
- La ownership del stock (persona natural) y la separación entre empresas
  quedan intactas: nada en el esquema actual las presupone.

**Alternativas descartadas:**
- Crear ya `parties`/`companies`/`users`: son el objeto del prompt 02 y
  definir su cardinalidad aquí anticiparía decisiones no tomadas.

---

## ADR-006 — Identidad, Argon2id y sesiones opacas

**Estado:** Aceptada

Las contraseñas se almacenan exclusivamente como hashes Argon2id (mínimo 12
caracteres). Los clientes reciben un token aleatorio bearer; en base de datos
solo se conserva su SHA-256, con expiración fija de 12 horas y revocación al
cerrar sesión. No se crea owner ni datos de empresa ficticios en migraciones.
El alcance RBAC admite global/empresa/etapa como etiquetas; la política de
etapas y el CRUD/seed administrativo requieren definición e implementación
posteriores. El algoritmo SHA-256 se usa para tokens de alta entropía, no para
contraseñas.
- Crear tablas placeholder de negocio: violarían "no inventar reglas de
  negocio".

Nota de corte: la última frase sobre CRUD/seed describe el momento original de
la decisión, no el estado actual. El código actual cuenta con seed y operaciones
administrativas; persisten las brechas contextuales y de rate limiting descritas
en la sección de riesgos posterior.
# Referencia histórica — Identidad y RBAC (implementación parcial)

- El acceso HTTP se valida contra asignaciones y permisos persistidos; overrides aplicables
  tienen precedencia sobre roles. El alcance global incluye solicitudes de empresa y el alcance
  de empresa solo coincide con la misma empresa. El owner global es reconocido por su asignación
  `owner` y mantiene acceso administrativo.
- El bootstrap `python -m app.modules.identity.seed_owner` requiere `APP_DATABASE_URL`,
  `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD`; no sustituye la contraseña de un usuario existente.
  Normaliza email con `strip().casefold()` y no imprime el secreto ni su hash.
- Este corte histórico describía lectura/creación solamente. El código inspeccionado ahora también
  contiene edición/desactivación, asignación/revocación de roles y grants de permisos; véase el
  bloque de estado actual que sigue.

## Estado actual verificado en código — Identidad/RBAC y riesgos

- El seed `app.modules.identity.seed_owner` crea idempotentemente usuario/rol owner, asignación y
  grants globales; requiere variables de entorno y rehúsa promover una cuenta preexistente ajena.
- Existen operaciones CRUD administrativas más amplias que las descritas en el reporte histórico,
  con protección de último owner para desactivación y revocación. Esto no acredita cobertura de
  pruebas actual ni resuelve todo el riesgo de autorización.
- Los guards genéricos de permiso verifican el grant por defecto en contexto global. Asignaciones
  `stage` se rechazan y no hay enforcement contextual completo por empresa/etapa para catálogo e
  inventario, cuyas rutas requieren owner global.
- La migración y la configuración incluyen soporte preparatorio de rate-limit, pero el handler de
  login no aplica límites. No describir rate limiting como implementado ni asumir que un gateway
  externo lo provee.
- Inventario no lleva contabilidad de reservas; disponibilidad devuelve `reserved` y `available`
  como null. Las transiciones de reservas/liberaciones/expiración permanecen sin decisión e
  implementación.

---

## ADR-007 — Catálogo inicial y precios solo para owner global

**Estado:** Aceptada para este primer corte.

El esquema agrega productos, variantes con SKU único global, publicación por variante/empresa/canal
y precios `NUMERIC(12,2)` con vigencia/auditoría. Se preserva la separación de empresa/canal en
persistencia. Como el `require_permission` actual solo expone una verificación de grant global y no
provee autorización HTTP multiempresa, todas las rutas de catálogo exigen la asignación `owner` de
ámbito global. Así, ningún rol restringido recibe precios de otras empresas. No se afirman permisos
por empresa hasta que el modelo de autorización reciba el contexto empresa de forma verificable.
No se implementan reglas de personalización ni carga de archivos.

### Actualización: edición y desactivación controlada del catálogo

- Los productos y variantes se editan con PATCH parcial y validación en el
  límite HTTP. Se rechazan campos adicionales y la ausencia de cambios.
- Desactivación y eliminación lógica conservan filas y referencias históricas;
  desactivar producto inactiva variantes y publicaciones, y desactivar variante
  despublica esa variante. No se borran precios ni líneas de pedidos.
- Reactivar un producto no reactiva sus variantes ni republica sus canales. Una
  variante solo puede activarse si el producto padre está activo y no eliminado;
  en caso contrario PATCH responde 409. Esta política conservadora se mantiene
  hasta acordar explícitamente una regla de reactivación automática.
- La restricción existente mantiene SKU único global incluso después de
  desactivar/eliminar lógicamente una variante. No se permite reutilizar SKU
  sin una regla explícita de negocio.
- Solo el owner global de sistema puede ejecutar estas operaciones; no se
  amplía el modelo de autorización contextual.
# Sprint 4 — plantillas de workflow (alcance limitado)

- Se implementan únicamente plantillas y versiones inmutables de sus definiciones. Las versiones almacenan pasos/transiciones como snapshot JSON validado; cambios posteriores se representan con una nueva versión.
- Solo el owner de ámbito global puede definir y consultar. El propietario global se registra como el usuario que crea la plantilla; no se infieren empresas ni productos.
- Decisión de alcance: no se crean etapas reales, estados de órdenes de producción, ejecución, activación, permisos por etapa, historial operativo, ni relaciones con pedidos/inventario. Eso queda fuera de esta entrega de backend base.
- La tabla de pipelines productivos sigue pendiente según `CONTEXT/07_SPRINT_4_PIPELINES.md`; no se sembraron workflows ficticios ni reales.

## ADR-010 — BOM inmutable y cálculo teórico aislado

- `0008_immutable_bom` encadena después de `0007_workflow_templates` y guarda una
  definición por variante de salida, versiones numeradas y componentes con
  cantidad `NUMERIC(18,6)` y unidad explícita. Editar significa crear versión.
- Solo el owner global de sistema puede crear/leer definiciones y simular.
  No se infieren unidades, factores de conversión, mermas ni costos/precios.
- La simulación multiplica cantidad solicitada por cantidad explícita del
  componente usando `Decimal`; no lee inventario ni crea reservas, movimientos,
  órdenes o bloqueos. Es estrictamente teórica.
- Las tablas de plantilla, versiones selladas y componentes tienen triggers
  PostgreSQL que impiden modificación/eliminación (la versión solo permite
  sellado dentro de la transacción creadora).
- Dependencia pendiente: integración futura con el pipeline aprobado y con un
  servicio de reservas transaccional. Hasta entonces no equivale a disponibilidad
  ni autoriza fabricación.

## ADR-011 — Sesiones de caja declarativas, sin movimientos

- `0009_cash_sessions` registra apertura y cierre declarados por empresa, con
  importes `NUMERIC(18,2)`, timestamps con zona horaria y actor en ambos hitos.
- Solo owner global de sistema puede abrir/cerrar. No se infieren permisos de
  cajero ni se ofrece acceso por empresa.
- Apertura serializa por bloqueo de la fila de empresa y hay índice único
  parcial por empresa para una sola sesión abierta; cierre bloquea la sesión.
- No se definen importe mínimo, duración, reglas de arqueo, conciliación o
  tratamiento de descuadres, pues el sprint no los especifica. No se calcula
  diferencia entre apertura y cierre.
- No se crean pagos, movimientos monetarios, asignaciones ni efectos contables;
  el importe es una declaración, no evidencia de fondos recibidos.
