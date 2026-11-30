# Alcance y límites del proyecto

**Proyecto:** AdminGranFormato — PerfectWork y Supercupos

**Base:** `CONTEXT/00_INSTRUCCIONES_MAESTRAS.md` y documentos `01`–`15`.
**Estado:** definición documental; implementación no iniciada ni verificada.

## Objetivo

Planificar seis semanas (seis sprints de cinco días hábiles) para un MVP administrativo y piloto controlado de las dos marcas. La existencia de un plan no implica que haya capacidad, fechas calendario, responsables asignados, aprobación comercial ni software implementado. El alcance se debe revalidar con negocio y equipo antes de comprometer una entrega.

## Compromisos funcionales del MVP según el contexto fuente

- Una planta de fabricación y un punto de venta físico.
- Administración de identidad, empresas legalmente distintas, sedes y permisos granulares; inventario compartido cuyo titular es la persona natural, no automáticamente alguna empresa.
- Catálogo/variantes y precios independientes por empresa/canal; inventario con movimientos auditables y reservas.
- POS y pedidos para artículos disponibles en stock o fabricación bajo pedido; pedidos multiproducto admitidos en el modelo, con asignación de rutas aún por definir.
- Caja, pagos parciales, abonos y saldos pendientes, sin pasarela real comprometida.
- Producción configurable, recetas/versiones y consumo trazable; no se fijan etapas reales sin datos de negocio.
- Módulo administrativo de salario fijo y adelantos, sujeto a validación; no equivale a liquidación laboral legal integral.
- Aseguramiento de calidad, seguridad, respaldos y preparación de piloto. Despliegue real sujeto a acceso y aprobación.

Los elementos anteriores expresan alcance previsto por los prompts, no funcionalidades existentes ni aceptación final de negocio. Prioridad P0/P1/P2 por historia y responsables deben confirmarse en `docs/backlog.md`.

## Condicionados o fuera del compromiso de seis semanas

- Tiendas completas para ambas marcas, portal público avanzado y checkout productivo.
- Pasarela real: depende de proveedor, credenciales y contratos aprobados.
- DIAN / factura electrónica, contabilidad general y reglas fiscales o interpartes.
- Liquidación laboral legal integral, PILA, prestaciones y deducciones legales.
- Reglas definitivas para precios personalizados, tabla real de pipelines y rutas por línea de pedidos mixtos.
- Datos fiscales/documentales del titular persona natural.
- Capacidad, SLA, costo de infraestructura, RPO/RTO o fecha de producción garantizados sin validación/mediciones.

## Restricciones transversales

Stack indicado: FastAPI/Python, SQLAlchemy 2, Alembic, PostgreSQL, React/TypeScript, Docker Compose y REST `/api/v1`; monolito modular. UUID, timestamps con zona horaria, `Decimal`/`NUMERIC`, autorización backend, transacciones e idempotencia en operaciones críticas, auditoría y secretos fuera del repositorio. No registrar contraseñas ni datos sensibles. Los seeds demostrativos deben identificarse como ficticios y no activarse como reglas productivas.

## Cambio de alcance

1. Registrar solicitud, motivo, requisito/historia afectada, beneficio, urgencia y dependencia; no editar silenciosamente este compromiso.
2. Analizar impacto en plazo/capacidad, seguridad, datos, pruebas y entregables condicionados.
3. Responsable de aprobación: **pendiente de designación por el proyecto**. Hasta su confirmación, ninguna ampliación se considera aprobada.
4. Documentar aprobación o rechazo, decisión, versión afectada y tareas reordenadas en decisiones/estado/backlog; actualizar trazabilidad.
5. Si afecta una decisión de negocio pendiente, bloquear la regla dependiente o mantener una abstracción configurable; no inventar el comportamiento.

## Criterio de terminado del plan

Cada historia tendrá responsable asignado (persona por confirmar), prioridad validada, dependencias, aceptación verificable y prueba asociada. Cada sprint tendrá demo/evidencia y revisión de bloqueos. No se declara implementado, probado, desplegado ni aceptado sin evidencia correspondiente.
