# Registro de decisiones y bloqueos

Este registro distingue restricciones explícitas de decisiones aprobadas. El contexto disponible no documenta actas ni aprobaciones; por tanto, no se atribuyen decisiones nuevas al negocio. Las tecnologías descritas en la sección de fundación son hechos observados en el código, no decisiones de negocio aprobadas ni evidencia de validación en ejecución.

## Fundación técnica observada (estado de código)

### Requisito confirmado: precios de las tiendas virtuales

- Las tiendas **mayorista** y **minorista** consultarán el mismo inventario físico. Para una misma variante, cada tienda tendrá su propio precio, configurado por separado.
- El precio se resuelve por variante, empresa vendedora y canal; la disponibilidad se consulta en el inventario compartido, sin duplicar saldos por tienda. Un pedido confirmado conserva el precio de su canal como dato histórico.
- **Supercupos es la tienda mayorista** (`supercupos_web`) y **PerfectWork es la tienda minorista** (`perfectwork_web`). El canal POS mantiene su configuración independiente.
- El administrador gestionará los dos precios y las imágenes desde la ficha administrativa del producto. Los precios se configuran por variante y canal; esto no implica duplicar productos ni inventario. El proveedor de almacenamiento y las reglas de publicación de imágenes aún no están definidos.
- **Demo aprobada por el usuario:** gestión de precios independientes para Supercupos mayorista y PerfectWork minorista desde la ficha administrativa de una variante, con datos de prueba. Esta aprobación no cubre imágenes, tiendas virtuales, confirmación de ventas ni cobros.

| Área | Evidencia en repositorio | Límite actual |
|---|---|---|
| Frontend | React 19, TypeScript, Vite y React Router; pantallas de identidad, catálogo, inventario y flujos borrador. Workflows/BOM y caja son experimentales. | UI experimental/parcial; no equivale a flujos aprobados para operación. |
| Backend | FastAPI, SQLAlchemy 2 async, Alembic y PostgreSQL vía `asyncpg`; catálogo, inventario, workflows/BOM borradores y caja experimental. | RBAC por empresa únicamente para lectura de caja; no asumir permisos completos por empresa/etapa. |
| Persistencia | El corte actual reporta migración `0014`; reportes anteriores consignaron `0013`, `0012` y `0010`. | La ejecución de CI en GitHub no está confirmada. No se infiere validación de despliegue por la prueba reportada. |
| Desarrollo local | `compose.yaml` configura PostgreSQL 16, API en `127.0.0.1:8000`, web en `127.0.0.1:5173` y volumen `postgres_data`. | Se reportó Compose raíz con proxy, seed de owner y alta de entidades, además de E2E con Docker aislado. El entrypoint API aplica migraciones por defecto (`RUN_MIGRATIONS=false` las omite). |

Comandos Compose previstos desde raíz: `cp .env.example .env`, `docker compose config`, `docker compose up --build`, `docker compose ps`, `docker compose logs -f api` y `docker compose down`. El reporte de Compose con proxy, migración `0010`, seed owner y alta de entidades es evidencia reportada, no evidencia de ejecución de CI. El archivo de ejemplo usa credenciales solo de desarrollo.

Los reportes recibidos consignan, en cortes distintos, 89 backend/55 frontend, 91 backend/61 frontend y 97 backend/63 frontend aprobados, además de un corte posterior de 115/64. El corte más reciente reporta 127 backend y 81 frontend. También reporta TrustedHost, rate limiting, Argon2 en threadpool con hash dummy, locks para login/reset, validación same-origin, límites en gestión de sesiones y guard de base de datos de pruebas. Se reporta smoke aislado con Compose para readiness `200→503→200`; no hubo prueba en navegador real. Son conteos y cambios reportados, no una garantía de estado del árbol actual; la ejecución de CI en GitHub no está confirmada. Se preservan las cifras históricas sin tratarlas como un único conteo acumulado.

## Restricciones confirmadas por los documentos fuente

| ID | Restricción | Estado |
|---|---|---|
| C-01 | PerfectWork y Supercupos son empresas legalmente distintas y operan separadamente. | Confirmada en contexto |
| C-02 | El titular del inventario compartido es persona natural; no asumir titularidad empresarial. | Confirmada; identificación y tratamiento fiscal/documental pendientes |
| C-03 | MVP: una planta y un punto de venta físico. | Confirmada en contexto |
| C-04 | No incluir DIAN en el MVP; recibo interno no es factura electrónica. | Confirmada en contexto |
| C-05 | No usar floats para dinero; usar Decimal/NUMERIC para COP/cantidades; UUID y timestamps con zona horaria. | Restricción técnica indicada |
| C-06 | Seis semanas priorizan MVP administrativo; tiendas completas y pagos reales son condicionados/fase posterior. | Confirmada como prioridad, no como estimación de capacidad validada |

## Bloqueos que requieren definición externa

| ID | Pendiente | Efecto / tratamiento mientras tanto | Quién confirma |
|---|---|---|---|
| B-01 | Datos y representación documental/fiscal del titular persona natural; reglas contables entre partes. | No inventar número fiscal, transferencia ni tratamiento contable; no cerrar reglas dependientes. | Negocio/asesoría correspondiente, por designar |
| B-02 | Tabla real y reglas de pipelines/etapas. | Motor configurable y versionable; datos de demo ficticios, inactivos. | Responsable de producción, por designar |
| B-03 | Fórmula/reglas de precio personalizado. | Interfaz extensible; bloquear checkout de casos sin regla aprobada. | Responsable comercial, por designar |
| B-04 | Confirmación y rutas de pedidos multiproducto con rutas diferentes. | No decidir política de confirmación/ruteo. | Negocio/operaciones, por designar |
| B-05 | Proveedor de pagos, credenciales y condiciones. | No integrar ni prometer pagos reales. | Responsable de pagos, por designar |
| B-06 | RPO/RTO, presupuesto, proveedor y topología de hosting. | Estimaciones de infraestructura no equivalen a capacidad garantizada; no publicar cotizaciones no verificadas. | Negocio/operaciones, por designar |
| B-07 | Responsables, aprobación de cambios y capacidad efectiva del equipo. | El plan semanal es secuencia propuesta; no fijar compromisos de calendario. | Sponsor/líderes, por designar |

## Registro ADR

No se crean ADR aceptados porque no hay decisión aprobada que documentar. Las restricciones técnicas indicadas arriba son insumos de planificación, no evidencia de que se haya validado una arquitectura. Cualquier elección de diseño reversible o irreversible deberá registrarse con contexto, alternativas, consecuencias, responsable y estado (propuesta/aceptada/rechazada) una vez revisada.

## Estado observado en código (2026-11-30; no es aprobación de negocio)

- Bootstrap del owner: el seed CLI es idempotente y no promueve una cuenta existente que no sea owner; requiere `APP_DATABASE_URL`, `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD`.
- Rate limiting de login: implementado con contadores PostgreSQL compartidos entre instancias y migración `0005_login_rate_limits`. Esto no acredita despliegue ni ejecución de CI.
- Catálogo e inventario: presentes con flujos experimentales/borrador; la existencia de pantallas o endpoints no implica aprobación operacional.
- Workflows/BOM: implementación en estado borrador/experimental; etapas reales y reglas de negocio no aprobadas.
- Caja: experimental, aunque se reporta idempotencia de sus operaciones. El RBAC por empresa cubre únicamente lectura de caja. La regla de una caja por empresa está pendiente.
- Reservas y pagos: no implementados. Venta confirmada: no aprobada. No inferir que existen como capacidades aprobadas ni completar reglas de operación por documentación.
- Pedido: el reporte E2E indica que el intento inicial devolvió `422` por configuración no publicable/precio y que pasó tras ajustar la configuración. Esto no equivale a una venta confirmada.
- Siguen vigentes las restricciones C-01–C-06 y los bloqueos B-01–B-07. En particular, titularidad documental/fiscal, pipelines/etapas reales, precios personalizados, rutas multiproducto y regla de una caja por empresa no se resuelven aquí. También quedan pendientes reservas, pagos, RBAC contextual completo y atributos de entidades; venta confirmada no está aprobada.

## Actualización de evidencia reportada (2026-11-30; no constituye decisión aprobada)

- El corte más reciente reporta 127 pruebas backend y 81 frontend aprobadas. Son resultados reportados, no verificados aquí.
- Se reporta TrustedHost, rate limiting, Argon2 en threadpool y hash dummy, locks en login/reset, validación same-origin, gestión de sesiones con límites y guard de base de datos de pruebas. Se reporta smoke aislado con Compose que recorrió readiness `200→503→200`. No hubo prueba en navegador real; nada de ello se interpreta como una garantía de seguridad, ejecución de CI ni validación de despliegue.
- Los backups reportados son locales y tienen limitaciones; no se afirma copia externa, cifrado, aptitud para producción, cumplimiento de RPO/RTO ni recuperación ante desastre.
- Se añadió un workflow de CI, pero no se ha confirmado su ejecución en GitHub; no consta resultado de CI.

Esta actualización solo registra evidencia y sus límites. No altera restricciones, decisiones ni pendientes; permanecen vigentes los bloqueos B-01–B-07 y los pendientes operacionales consignados arriba.

## Actualización de evidencia reportada (2026-11-30; corte más reciente)

- Se reportan FastAPI `0.133` y Starlette `1.3.1`, junto con `pip-audit` de dependencias de producción sin vulnerabilidades conocidas reportadas. El resultado no es una auditoría integral ni cubre vulnerabilidades no conocidas.
- Se reporta smoke autenticado en Compose con aplicación de migración `0014`; no se verificó independientemente aquí y no demuestra ejecución de CI GitHub ni validación de despliegue.
- TrustedHost está condicionado a `APP_TRUSTED_HOSTS`. El ejemplo de desarrollo incluye `localhost`, `127.0.0.1` y `api`; en producción se requieren hosts explícitos sin comodines. Esto no confirma que los hosts de un entorno desplegado estén configurados correctamente.
- Se reportan pruebas de carrera de login frente a cambio de contraseña y desactivación de cuenta usando bloqueo de fila. El alcance es el de esos casos de prueba, no una garantía sobre todas las intercalaciones concurrentes.
- El corte reporta 127 pruebas backend y 81 frontend aprobadas, no verificadas aquí. No hubo prueba en navegador real y no consta ejecución de CI en GitHub. Las limitaciones reportadas de backups locales permanecen: no acreditan copia externa, cifrado, aptitud productiva, RPO/RTO ni recuperación ante desastre.

Esta evidencia no añade ni modifica decisiones aprobadas, restricciones o bloqueos; siguen vigentes C-01–C-06 y B-01–B-07.

## Actualización de evidencia reportada (2026-11-30; commits c9a1094, 9a3493d y 969b173)

- `c9a1094`: paginación del kardex y prevención de resultados obsoletos; se añadieron pruebas backend y frontend.
- `9a3493d`: pruebas API adicionales de conflictos y carreras de idempotencia.
- `969b173`: edición segura de cantidades de artículos en pedidos borrador; incluye la migración `0016_repeatable_operation_audit` y pruebas de auditoría.
- Se reportan 141 pruebas backend y 87 frontend aprobadas; no se verificaron independientemente en este corte.
- En la prueba E2E de API por nginx se reportan llamadas correctas para replay/conflict y auditoría sin cambios de inventario/caja. El script falló su aserción textual por comparar `5` con `5.000000`; no declarar el script E2E verde.
- CI en GitHub y navegador real siguen sin verificarse. Esta actualización es evidencia reportada, no una decisión aprobada, y no altera restricciones ni pendientes: C-01–C-06 y B-01–B-07 permanecen vigentes.
