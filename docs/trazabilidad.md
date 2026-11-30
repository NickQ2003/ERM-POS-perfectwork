# Trazabilidad inicial de requisitos

Matriz de planificación basada en los prompts fuente `CONTEXT/00` y `CONTEXT/01`–`15`. Los identificadores son claves documentales creadas aquí para seguimiento; no reemplazan IDs de requisitos de una SRS futura. API, tablas y pantallas concretas quedan **por definir durante diseño**; no se inventan contratos o esquemas. Toda fila tiene implementación y prueba pendientes.

| ID | Requisito / resultado | Fuente | Módulo previsto | Sprint | Prueba/evidencia de aceptación prevista | Estado |
|---|---|---|---|---|---|---|
| TR-01 | Stack, entorno local reproducible, health/readiness, migración y CI. | 00, 01 | Plataforma | 1 | Arranque limpio, conectividad, health, upgrade/downgrade, lint/tipado. | Pendiente |
| TR-02 | Identidad, permisos backend, alcance por empresa/rol y sesiones seguras. | 00, 02 | Identidad/RBAC | 1 | 401/403, expiración/revocación, último owner, hashing, aislamiento. | Pendiente |
| TR-03 | Empresas distintas y titularidad del stock separada de empresa vendedora. | 00, 02, 04, 13 | Identidad/datos/inventario | 1–2 | Prueba de FK/integridad y escenarios de aislamiento/titularidad; definición fiscal pendiente. | Pendiente |
| TR-04 | Catálogo/variantes con publicación y precios independientes por canal. | 00, 03, 13 | Catálogo | 2 | SKU único, precios/visibilidad aislados, validaciones y carga segura. | Pendiente |
| TR-05 | Ledger de inventario, reservas e idempotencia sin sobreventa. | 00, 04, 13 | Inventario | 2 | Concurrencia, reintentos, liberación, permisos y movimientos inmutables. | Pendiente |
| TR-06 | POS/pedidos de stock y fabricación, empresa explícita y precio histórico. | 00, 05 | Ventas/POS | 3 | Multiítem, snapshots, cancelación/reserva, E2E; reglas faltantes bloquean casos aplicables. | Pendiente |
| TR-07 | Caja por empresa y pagos parciales, abonos y saldos. | 00, 06 | Caja/pagos | 3 | Pagos parciales, arqueo/diferencias, aislamiento e idempotencia. | Pendiente |
| TR-08 | Pipelines versionados y estados con auditoría, sin etapas reales inventadas. | 00, 07 | Producción/workflows | 4 | Máquina de estados, RBAC, versión inmutable y retry; tabla real pendiente. | Pendiente |
| TR-09 | Recetas/versiones, reservas y consumo de materiales auditable. | 00, 08, 13 | Producción/inventario | 4 | Decimales, concurrencia, cancelación, idempotencia/rollback; datos reales pendientes. | Pendiente |
| TR-10 | Salario fijo y adelantos administrativos con privacidad, sin liquidación integral. | 00, 09 | Nómina | 5 | Permisos, duplicados, cierre/ajustes; validación laboral pendiente. | Pendiente |
| TR-11 | Contratos/canales, tracking mínimo y prototipo condicionado; sin prometer tiendas finales. | 00, 10 | Integraciones/canales | 5 / posterior | Aislamiento, enumeración, precios, webhooks idempotentes si proveedor aprobado, E2E. | Pendiente/condicionado |
| TR-12 | QA seguridad, concurrencia, observabilidad y UAT. | 00, 11 | Calidad/seguridad | 6 | E2E, 401/403, carga sintética, informe de defectos y restore aislado. | Pendiente |
| TR-13 | Despliegue piloto seguro, runbooks, capacitación y aceptación documentada. | 00, 12 | Operaciones | 6 | Smoke tests, recuperación, permisos y acta aprobada; despliegue real condicionado. | Pendiente |
| TR-14 | ERD/modelo relacional, diccionario, invariantes y migraciones incrementales. | 13 | Datos | Transversal desde 1 | FK/constraints, up/down, concurrencia e integridad referencial. | Pendiente |
| TR-15 | Requisitos detallados, evaluación de infraestructura/capacidad con supuestos y medición. | 14, 15 | Arquitectura/operaciones | Transversal | Matriz de cobertura, carga sintética y restore; RPO/RTO por confirmar. | Pendiente |

## Trazabilidad por implementar en la SRS

Para convertir esta matriz en trazabilidad de diseño, cada requisito debe registrar actor, prioridad aprobada, precondiciones, flujo, excepciones, aceptación, responsable, API, tabla, pantalla, prueba y sprint. No hay contratos API, esquema implementado, pantallas ni pruebas en el repositorio inspeccionado; esos enlaces están pendientes, no se infieren.
