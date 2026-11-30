# Backlog de planificación

**Estado global:** pendiente de priorización/aprobación y de implementación. Historias derivadas de los prompts del proyecto; criterios resumidos de esos documentos, no evidencia de construcción. Las semanas son la secuencia propuesta de seis sprints, no fechas ni estimación de capacidad validada.

Prioridad sugerida para ordenar conversación: **P0** habilitador o integridad del MVP; **P1** flujo administrativo dentro de la ventana prevista; **P2** condicionado/fase posterior. Esta clasificación es propuesta de planificación, no aprobación del negocio. Responsable personal para cada historia: **por asignar**; rol consultado se indica solo como referencia pendiente de confirmación.

| ID | Sprint | Historia / resultado esperado | Prioridad propuesta | Dependencias | Aceptación verificable resumida | Responsable |
|---|---|---|---|---|---|---|
| H01 | 1 | Base reproducible: API, UI, PostgreSQL, migraciones, health/readiness y CI. | P0 | Ninguna | Arranque limpio documentado; readiness detecta DB caída; migración reversible; sin secretos. | Ingeniería, persona por asignar |
| H02 | 1 | Identidad, separación de empresas y RBAC. | P0 | H01 | Pruebas 401/403, límites entre empresas, expiración/revocación, último owner y hash seguro. | Seguridad/ingeniería, persona por asignar |
| H03 | 2 | Catálogo, variantes y publicación/precios por canal. | P1 | H01, H02 | SKU duplicado rechazado; precios/publicación aislados por canal; archivos validados. | Catálogo/comercial, persona por asignar |
| H04 | 2 | Inventario compartido, titularidad, ledger y reservas. | P0 | H02, H03 | Sin sobre-reserva concurrente; movimientos no se borran; reintentos idempotentes; titular explícito. | Operaciones/inventario, persona por asignar |
| H05 | 3 | POS, pedidos y captura de snapshots. | P1 | H03, H04 | Precio histórico preservado; venta no excede stock; empresa vendedora explícita; fabricación inicia solicitud sin inventar etapas. | Ventas, persona por asignar |
| H06 | 3 | Caja, pagos parciales, abonos y saldos. | P1 | H05 | Pagos cuadran con saldos; cierre registra diferencias; aislación por empresa; reintento no duplica. | Caja/finanzas, persona por asignar |
| H07 | 4 | Workflows productivos configurables/versionados. | P1 | H05 | Transiciones autorizadas auditadas e idempotentes; orden preserva versión; seeds ficticios inactivos. Bloqueada por B-02 para reglas reales. | Producción, persona por asignar |
| H08 | 4 | Recetas/BOM versionadas, reservas y consumo auditable. | P1 | H04, H07 | Sin doble descuento; receta/versiones preservadas; concurrencia/rollback probados; sin cantidades ficticias usadas como reales. | Producción/inventario, persona por asignar |
| H09 | 5 | Salario fijo y adelantos administrativos con privacidad. | P2 | H02, H06 | Acceso restringido; adelanto no se aplica dos veces; cambios versionados y ajustes auditables. Excluye liquidación legal integral. | Nómina/asesoría, persona por asignar |
| H10 | 5 | Contratos de canal público, tracking y prototipo condicionado. | P2 | H03, H05, H07 | Sin fuga entre empresas; tracking minimiza datos; pago no se marca confirmado sin verificación. Tiendas finales no comprometidas. | Canales/comercial, persona por asignar |
| H11 | 6 | QA, seguridad, rendimiento y UAT de flujos críticos. | P0 | H01–H10 según selección aprobada | Evidencia de pruebas; cero bloqueantes P0; vulnerabilidades críticas conocidas mitigadas; restore probado y aceptación de negocio. | QA/seguridad y negocio, personas por asignar |
| H12 | 6 | Preparación de despliegue piloto, runbooks y handoff. | P0 | H11 | Instalación reproducible, recuperación probada, owner valida flujo; aprobación/acceso previos a producción real. | Operaciones, persona por asignar |
| H13 | Transversal | ERD, diccionario, invariantes, migraciones incrementales y pruebas de integridad/concurrencia. | P0 | H01, H02 | FK/constraints y migraciones up/down desde cero; titularidad y precios separados; pruebas documentadas. | Datos/ingeniería, persona por asignar |
| H14 | Transversal | Requisitos verificables, criterios de infraestructura y medición de capacidad. | P1 | H01 | Supuestos identificados; carga sintética y restore; RPO/RTO por confirmar; no declarar capacidad sin medición. | Arquitectura/operaciones, persona por asignar |

## Posterior o condicionado (sin compromiso de sprint)

- Tiendas finales de ambas marcas, portal avanzado, pasarela real y checkout público de producción.
- DIAN, contabilidad general/interpartes y liquidación laboral legal completa.
- Reglas de negocio bloqueadas B-01 a B-05 en `docs/decisiones.md`.

Una historia no entra a ejecución comprometida hasta validar responsable, prioridad, capacidad, dependencias y decisión de negocio que la desbloquee. La matriz requisito→módulo→prueba→sprint está en [`trazabilidad.md`](trazabilidad.md).
