# Estado del proyecto

## Actualización: consola administrativa y piloto local POS

El corte actual y sus decisiones se registran en
[Plan de avance](plan-avance.md). La consola administrativa dispone de
catálogo, precios por canal, imágenes privadas, borradores y reservas con
liberación. El piloto agrega acceso con contraseña por sede, caja declarativa,
consulta de inventario compartido y creación de borradores POS. Las
operaciones POS nuevas están desactivadas por defecto. Solo se habilitaron con
datos ficticios en una demo local separada.

La confirmación de stock sigue limitada a pruebas. No se habilitaron ventas,
cobros ni publicación pública. Para el estado del alcance POS y su
configuración, consultar [POS por sede](pos-por-sede.md).

## Historial de estado

**Corte documental:** 2026-11-30.

**Estado:** fundación y flujos experimentales presentes; no listos para producción.
**Evidencia:** el corte actual reporta 141 pruebas backend y 87 frontend aprobadas. También reporta endurecimiento previo y cambios recientes, incluida la migración `0016`. Son evidencias reportadas, no una ejecución verificada aquí; no hubo prueba en navegador real y la ejecución de CI en GitHub no está confirmada.

## Fundación visible en código (no equivale a MVP funcional)

- **Frontend:** React 19 + TypeScript + Vite. Incluye login, panel y pantallas de identidad, catálogo, inventario y flujos de borrador; workflows/BOM y caja se consideran experimentales. El login usa la API y mantiene el token en memoria.
- **Backend:** FastAPI + SQLAlchemy async + PostgreSQL (`asyncpg`) + Alembic. Hay catálogo, inventario y pedidos en borrador, además de workflows/BOM y caja experimentales. Las operaciones mutables de pedidos y apertura/cierre de caja exigen `Idempotency-Key`; inventario recibe `idempotency_key` en el cuerpo. El RBAC contextual se aplica a lectura de caja por empresa, no de forma general: varias rutas, incluidas escrituras de caja, exigen owner global.
- **Operaciones:** caja permite sesiones declarativas con máximo una abierta por empresa e importes de apertura/cierre de hasta 18 dígitos y 2 decimales; no registra movimientos, pagos ni conciliación. Reservas y pagos no están implementados y la venta confirmada no está aprobada. Siguen pendientes las etapas reales y atributos de entidad. No asumir que los flujos experimentales habilitan operaciones reales.
- **Compose raíz:** se reportó ejecución con proxy, aplicación de la migración `0010`, seed de owner y alta de entidades. Esta evidencia reportada no equivale a CI ni a aprobación de negocio.

### Comandos Compose documentados

Desde la raíz: `cp .env.example .env`, `docker compose config`, `docker compose up --build`, `docker compose ps`, `docker compose logs -f api`, `docker compose down`. El Compose raíz requiere `APP_LOGIN_RATE_LIMIT_SECRET`; el placeholder del `.env.example` es solo para desarrollo. El arranque aplica migraciones, pero no ejecuta el seed de owner. Para crearlo se configura `APP_DATABASE_URL`, `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD` y se ejecuta desde `apps/api`: `python -m app.modules.identity.seed_owner`. Se conserva el reporte de ejecución Compose con proxy indicado arriba; no se afirma que todos estos comandos se hayan ejecutado. `down` conserva el volumen; `down -v` elimina datos persistidos locales.

## Hitos propuestos (plan histórico; no es reporte de entrega)

| Semana | Hito esperado según secuencia | Estado |
|---|---|---|
| 1 | Base técnica, identidad, separación de empresas y permisos (H01–H02). | Fundación parcial; identidad y permisos en desarrollo |
| 2 | Catálogo, precios por canal e inventario (H03–H04). | Pendiente; titularidad fiscal/documental por definir |
| 3 | POS/pedidos y caja/pagos parciales (H05–H06). | Pendiente; reglas personalizadas y proveedor de pago no aprobados |
| 4 | Workflows configurables y recetas/consumo (H07–H08). | Pendiente; tabla real de pipelines y reglas aún no disponibles |
| 5 | Nómina administrativa y contratos/prototipo de canal (H09–H10). | Pendiente; no equivale a nómina legal integral ni tiendas terminadas |
| 6 | QA/UAT, hardening y preparación de piloto (H11–H12). | Pendiente; requiere evidencias, responsables y aprobación de negocio |
| Transversal | Especificación de datos, requisitos y evaluación de infraestructura (H13–H14). | Pendiente; no existen artefactos de implementación verificados |

## Bloqueos y próximos pasos

1. Nombrar responsables personales, sponsor/aprobador de alcance y participantes de negocio.
2. Confirmar capacidad real de equipo y calendario antes de comprometer las seis semanas.
3. Resolver o asignar dueños/fechas para B-01–B-07; las decisiones abiertas no se fijan por este plan.
4. Validar prioridades y criterios del backlog; completar requisitos detallados y trazabilidad por API, tabla, pantalla y prueba cuando se diseñen.
5. Ejecutar cada entrega con evidencias de pruebas, migraciones, demos y aprobación; actualizar este estado, sin marcar planes como implementados.

## Evidencia histórica de ejecución (reportes; no verificados en este corte)

Las pruebas de integración de identidad vacían tablas de la base configurada en `TEST_DATABASE_URL`. Usar exclusivamente una base efímera y aislada llamada `identity_test`; el nombre por sí solo no protege datos existentes. Reportes anteriores consignan 45 pruebas backend aprobadas con PostgreSQL efímero y luego una suite completa de 61 en el corte de pedidos borrador; ambas son cifras históricas reportadas, no verificadas aquí.

Los reportes anteriores consignan distintos conteos en momentos distintos (incluidos 18, 23 y 32 frontend y 35, 40, 45, 54, 61 y 63 backend; también 36 frontend). Un reporte anterior consignó 89 backend y 55 frontend; otro, 91 backend y 61 frontend, migración `0012` y un E2E en Docker aislado que recorrió alta de entidades, catálogo, asociación, inventario, borrador, workflow, BOM y caja declarativa. Luego se reportaron 97 backend/63 frontend con migración `0013`, idempotencia de pedidos y caja, y categorías y asociaciones. Un corte posterior reportó 115 backend/64 frontend, migración `0014`, auditoría de operaciones y smoke aislado en Compose con readiness de base de datos `200→503→200`. El corte más reciente reporta 127 backend/81 frontend y controles adicionales de autenticación, sesiones, pruebas y origen. No combinar conteos de cortes distintos ni tratar estos reportes como ejecución verificada sobre el árbol actual. Durante el intento de pedido se obtuvo `422` por configuración no publicable/precio; tras ajustar la configuración el intento pasó, pero esto no acredita una venta confirmada. La ejecución de CI en GitHub no está confirmada. No afirmar capacidad, seguridad, backups o aceptación de piloto hasta verificarlo.

Pendientes explícitos: reservas, pagos, RBAC contextual completo, definición de etapas reales y atributos de entidades.

## Actualización de evidencia reportada (2026-11-30)

- El corte más reciente reporta 127 pruebas backend y 81 frontend aprobadas. No se ejecutaron ni verificaron en este corte.
- Se reportan TrustedHost y validación same-origin, rate limiting, uso de Argon2 con threadpool y hash dummy, y locks en login/reset. Se reportan asimismo límites en la gestión de sesiones y guard de base de datos de pruebas. Estos controles no equivalen a una garantía de seguridad ni se verificaron aquí.
- Se reporta readiness y smoke aislado con Compose que recorrió `200→503→200`. No se probó en un navegador real ni equivale a CI o aprobación operacional.
- Los backups se describen como locales y con limitaciones: no demuestran copia externa, cifrado, estrategia de producción ni recuperación ante desastre. No se presenta aquí una verificación de backup/restore en este corte.
- Se añadió un workflow de CI, pero no se ha confirmado su ejecución en GitHub. No inferir que CI haya pasado.

Se conservan los reportes anteriores como historial; las evidencias anteriores y esta actualización son reportadas, no verificadas independientemente sobre el árbol actual. Siguen vigentes los bloqueos y pendientes anteriores.

## Actualización de evidencia reportada (2026-11-30; commits c9a1094, 9a3493d y 969b173)

- `c9a1094` añade paginación del kardex y prevención de resultados obsoletos, con pruebas backend y frontend.
- `9a3493d` añade cobertura de pruebas API para conflictos y carreras de idempotencia.
- `969b173` permite editar cantidades de artículos en pedidos borrador de forma segura, e incorpora la migración `0016_repeatable_operation_audit` y pruebas de auditoría.
- Se reportan 141 pruebas backend y 87 frontend aprobadas. No fueron ejecutadas ni verificadas independientemente en este corte.
- Se reporta prueba E2E de API por nginx: las llamadas de replay/conflict resultaron correctas y la auditoría mostró sin cambios en inventario/caja. La aserción textual del script falló al comparar `5` con `5.000000`; por tanto, **no declarar el script E2E verde**.
- CI en GitHub y navegador real siguen sin verificarse. Se mantienen los bloqueos y pendientes anteriores; esta evidencia no implica aprobación operacional.

## Actualización de evidencia reportada (2026-11-30; corte más reciente)

- Se reporta FastAPI `0.133` y Starlette `1.3.1`.
- `pip-audit` sobre dependencias de producción se reporta sin vulnerabilidades conocidas. Esto no cubre dependencias de desarrollo, vulnerabilidades aún no publicadas ni constituye una auditoría integral.
- Se reporta un smoke autenticado en Compose que alcanzó y aplicó la migración `0014`. Es evidencia reportada, no una ejecución verificada aquí ni validación en CI o despliegue.
- Para hosts, TrustedHost está habilitado cuando se configura `APP_TRUSTED_HOSTS`; el ejemplo de desarrollo lista `localhost`, `127.0.0.1` y `api`. Producción requiere hosts explícitos, sin comodines. La configuración del ejemplo no valida hosts de un despliegue real.
- Se reportan pruebas de carrera de login frente a cambio de contraseña y desactivación de usuario, con sincronización por bloqueo de fila. Esto cubre esos escenarios probados, no todas las carreras posibles ni la seguridad global del flujo.
- Se mantienen como reportados —no ejecutados ni verificados en este corte— 127 tests backend y 81 frontend aprobados. No se afirma prueba en navegador real ni ejecución/resultado de CI en GitHub. Backups locales limitados no demuestran copia externa, cifrado ni recuperación ante desastre; smoke/migración tampoco equivalen a aprobación operacional.
