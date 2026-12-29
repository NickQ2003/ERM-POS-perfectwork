# Paso a producción · PerfectWork y Supercupos

**Estado:** plan de implementación tras la validación funcional del MVP. Las metas son propuestas pendientes de medición y aprobación. [Tareas y dependencias](todo.md#producción) · [Alcance](../docs/alcance.md) · [Decisiones](../docs/decisiones.md).

**Primera salida:** una planta, un punto de venta, ambas empresas. Poder reconstruir el sistema, explicar cada saldo y retomar cada pedido incluso si se corta la comunicación justo cuando se cobra o se imprime. No habilitar una operación hasta superar sus pruebas de fallo. Mantener la demo separada.

## 1. Punto de partida y decisiones de salida

| Evidencia actual | Decisión de implementación |
|---|---|
| `apps/web/Dockerfile` publica `canvas` por defecto; `apps/web/canvas/model.js` contiene reglas locales. | Usar explícitamente `integrated` para producción. Portar la experiencia validada a React por flujo, con FastAPI y PostgreSQL como autoridad. Convertir las pruebas Canvas en casos de paridad. Bloquear en CI una imagen de demo en el destino real. |
| [POS por sede](../docs/pos-por-sede.md), módulos `identity`, `pos`, `orders`, `cash`, `inventory`, `workflows` y `bom` en `apps/api/app/modules/`. | Inventariar rutas y contratos reales antes de extenderlos. Reutilizar autenticación, reservas y mecanismos de `cash/idempotency.py`; verificar su alcance por actor, sede y operación. No asumir que caja administrativa y caja POS concilian. |
| [Respaldo local](../docs/respaldo-restauracion.md), `scripts/` y `.github/workflows/backup-restore.yml`. | Conservar el ensayo local y añadir recuperación real de base, objetos, configuración y claves bajo acceso controlado. El servicio web estático de la demo no cubre estas dependencias. |

Antes de dimensionar, dirección designa titulares y suplentes de caja, planta, soporte e infraestructura. Registrar horas de operación, equipos, contadores disponibles, protocolos de cada máquina, conexión local e Internet, picos de ventas, tamaño de artes, tolerancia a paradas y presupuesto. Confirmar si se exige vender durante una caída prolongada; la primera versión **bloquea escrituras sin servidor**. Si se requiere continuidad desconectada, decidir antes de la salida entre servidor local único con respaldo externo o diseño específico de cupos, stock y caja desconectados; nunca activar dos autoridades independientes.

Cerrar con negocio titularidad, precios, rutas por línea, tratamiento de cancelaciones, mermas, cobros inciertos y permisos de excepción. Documentar qué hacer con planchas incompletas. Bloquear combinaciones sin regla aprobada. Salarios y adelantos requieren aceptación separada o aplazamiento explícito; seguimiento público, pasarela, DIAN y control automático de maquinaria no son dependencias implícitas de este corte.

## 2. Objetivos de continuidad propuestos

RPO = pérdida máxima de datos aceptada; RTO = tiempo desde la interrupción hasta recuperar el servicio **validado**. Medir detección, decisión, restauración y conciliación por separado.

| Incidente | RPO objetivo | RTO objetivo y condición |
|---|---|---|
| Cierre del navegador, caída de API o corte Ethernet del puesto | 0 operaciones confirmadas perdidas | ≤ 5 min desde que vuelve la conectividad para consultar y resolver el estado digital. Medir además la duración total del corte. |
| Pérdida del nodo primario | 0 confirmaciones perdidas | ≤ 15 min con réplica síncrona durable en dominio independiente, promoción probada y aislamiento del primario anterior. Si se pierde la garantía, detener escrituras. |
| Pérdida del entorno o corrupción | ≤ 5 min de historial reciente para desastre de infraestructura | ≤ 2 h para recuperar en entorno limpio con archivos y conciliación. En corrupción histórica, medir aparte el intervalo a reconstruir desde el último punto sano; no prometer cinco minutos para borrados tardíamente detectados. |
| Parada física | Conservar controles confirmados; medir producción sin registrar | Avisar en ≤ 2 min desde detección; iniciar revisión en ≤ 15 min. Reparación depende del equipo. Proponer control cada 100 pliegos o 5 min, lo primero que ocurra, y en cada relevo. Validar viabilidad en planta. |

Si proveedor, volumen o presupuesto impiden estas metas, ajustar arquitectura o aceptar por escrito nuevos límites antes del lanzamiento. Una réplica también replica errores humanos. Un control digital no demuestra cuántas hojas salieron.

## 3. Contrato de operación recuperable

1. **Antes de enviar:** generar un identificador estable por intención, guardar localmente solo referencia opaca, contexto mínimo y estado pendiente antes del envío. Persistir borradores sensibles en servidor. Si el puesto no puede guardar la referencia, bloquear la operación crítica. Mostrar «Enviando», «Confirmada», «Por verificar» o «Rechazada», con hora y referencia. No usar el estado del cable como prueba de éxito.
2. **En servidor:** autenticar, validar empresa, sede, titular, ubicación, producto, etapa y responsable según corresponda. Registrar clave única, huella de la solicitud y resultado en la misma transacción que movimientos, versión, auditoría y eventos pendientes. Mismo alcance, clave y contenido devuelve el resultado previo tras revalidar permisos; contenido distinto genera conflicto. Añadir restricciones únicas de negocio independientes de la clave. Conservar referencias de efectos irreversibles durante toda su vida auditable.
3. **Ante concurrencia:** bloquear recursos en orden fijo, verificar versión y disponibilidad dentro de la transacción; un conflicto obliga a recargar. Una venta confirmada crea reservas o demanda por línea sin duplicados. Cada millar ocupa una posición única, sin mezclar productos; llenar por compatibilidad y orden. Congelar precios, BOM, ruta, perfil de máquina, arte aprobado y parámetros de cálculo. Una edición posterior no modifica trabajos en marcha.
4. **Si falta respuesta:** consultar por referencia en el servidor primario, incluso tras reiniciar. Otro puesto autorizado puede buscar pendientes por sede, caja, pedido y lote. Una respuesta ausente no prueba que no hubo efecto. Solo reenviar comandos digitales idempotentes con la misma clave y contenido recuperable. Aplicar espera creciente limitada; conflictos o dudas pasan a revisión. Nunca repetir automáticamente un cobro externo, entrega o impresión. Al volver la red, revalidar sesión, permisos y versión antes de continuar.
5. **Trabajo en segundo plano:** guardar evento y cambio juntos en PostgreSQL; despachar después del commit. Consumidores deduplican por evento y efecto, registran intentos, vencimiento de toma y error. Tras reintentos acotados, bandeja de intervención con responsable y alerta. Recuperar tareas digitales de procesos caídos; el vencimiento de un turno físico no libera la máquina. No mantener una transacción abierta durante una impresión.
6. **Dinero y entrega:** separar aceptación física del dinero, registro y emisión de comprobante. Si hay efectivo recibido o referencia externa incierta, inmovilizar esa operación y conciliar con arqueo o evidencia antes de resolver. Reimprimir solo copia identificada. Reversos mediante contramovimiento autorizado, nunca borrado. Impedir cierre con pendientes sin resolver y entrega con saldo, cupos pendientes o entrega previa. Registrar entrega física dudosa para revisión, sin segundo despacho.

## 4. Recuperación en taller

**Secuencia propuesta:** en cola → reservada → preparada → en ejecución → terminada → verificada. Desde preparación o ejecución se puede pasar a **interrumpida / por conciliar**. Solo el supervisor puede autorizar reanudación, traslado, reproceso o cancelación con motivo y evidencia. Separar estado del lote, intento físico y ocupación de máquina.

- **Preparar:** reservar insumos por lote sin descontarlos dos veces del disponible. Bloquear faltantes, arte pendiente y máquina incompatible. Identificar intento y hoja de trabajo con lote, posiciones, versión de arte, contador inicial y responsable. Verificar máquina/material antes de imprimir; convertir reserva a consumo una sola vez, respetando la etapa de consumo definida. Registrar devoluciones de sobrantes y consumos extra como movimientos vinculados.
- **Ejecutar:** guardar controles acumulados con secuencia, hora, contador, buenas, defectuosas, merma y operador. Evitar sumar dos veces un control repetido. Mantener bloqueo exclusivo por máquina y versión de asignación; rechazar comandos tardíos del puesto anterior. Si existe telemetría fiable, registrar último contacto; si no, usar reporte manual y alerta por control vencido. No deducir parada física de una desconexión.
- **Interrupción:** aplicar el procedimiento seguro del fabricante por personal autorizado. Identificar y separar material, anotar contador, hora, último control y folio de contingencia. No relanzar el archivo. Verificar físicamente la cola de impresión local, equipo y salida antes de cambiar de impresora. Si no se sabe si arrancó, mantener bloqueo.
- **Conciliar:** comparar último control, contador físico, piezas útiles por posición, desperdicio, material restante y archivo usado. Registrar diferencias con responsable y aprobación. Si no hay contador fiable, exigir recuento. Reanudar solo el faltante en un nuevo intento vinculado. Un traslado exige inmovilizar el anterior y recalcular compatibilidad, plancha, consumo y aprobación si cambia el arte. Cancelar libera solo reservas no consumidas.
- **Finalizar:** aprobar controles obligatorios y resolver incidencias. Ingresar buenas y reservar por pedido/SKU una sola vez; excluir defectuosas. Conservar trazabilidad desde venta hasta cada intento y ajuste. Verificar que ningún cupo se completa dos veces.

**Ensayo de aceptación:** tiraje de 1.000 pliegos útiles y 30 de merma prevista. Último control: 400 útiles. Tras corte se cuentan 450 impresos, 440 útiles uniformes y 10 defectuosos. Faltan 560 útiles, no 600 ni 1.000. De 1.030 retirados quedan 580; si no hay más daños, devolver 20 y dejar consumo neto 1.010. Repetir la conciliación no cambia saldos. Si el defecto afecta solo ciertas posiciones, calcular faltantes por cupo antes de autorizar el reproceso.

## 5. Infraestructura, datos y operación

### Reproducibilidad y seguridad

- Versionar definición de infraestructura, red, servicios y configuración no secreta. Separar desarrollo, preproducción y producción; solo datos sintéticos en ensayos ordinarios. Fijar dependencias, imágenes base por digest, versiones de PostgreSQL y extensiones. Construir una vez en CI y promover exactamente los mismos artefactos verificados. Registrar commit, digests, migración Alembic, configuración y versión de reglas en un manifiesto de entrega.
- Probar instalación en blanco y actualización desde la versión anterior con volumen representativo. Migraciones aditivas, relleno reanudable y verificado, cambio de lectura y retiro posterior de columnas. Serializar migraciones, limitar esperas de bloqueo y comprobar compatibilidad con la versión anterior. Si falla, detener promoción. No revertir datos mediante un downgrade destructivo.
- TLS, base privada, cuentas individuales, privilegios mínimos, secretos en gestor externo, acceso reforzado de infraestructura, revocación efectiva y registro de acciones privilegiadas. Validar permisos en API incluso con URL directa. Registro de auditoría protegido contra edición por operadores, sin tokens, artes ni datos personales innecesarios.
- Guardar artes e imágenes en almacenamiento privado versionado. Subir a zona temporal, validar tipo, tamaño, integridad y seguridad; publicar referencia solo tras comprobar persistencia. Aprobación ligada a versión exacta, responsable y evidencia. Impedir impresión de archivo ausente o alterado. Conservar versiones al menos durante la ventana de recuperación de la base.

### Respaldo y restauración

1. Configurar copias base diarias y archivado continuo de WAL para recuperación a un instante (PITR), retención inicial de 35 días, copia cifrada e inmutable en cuenta independiente y réplica de objetos. Verificar claves de recuperación con suplente. Alertar si el último punto recuperable común de base y objetos supera 3 min de retraso; al superar 5 min, suspender nuevas confirmaciones bajo esta política.
2. Verificar automáticamente cada día continuidad, antigüedad, integridad y capacidad. Restaurar semanalmente en red aislada sin impresoras, notificaciones ni cobros; simular pérdida completa mensualmente y antes de cambios críticos. Guardar tiempos, punto alcanzado, diferencias y quién validó. No usar los scripts locales directamente contra producción.
3. Ante desastre, declarar incidente, bloquear escrituras y trabajadores, aislar el origen, conservar evidencias y elegir punto sano. Restaurar base y versiones de objetos en destino nuevo. Verificar migraciones, integridad referencial, archivos aprobados, reservas, Kardex, caja, pedidos, colas y auditoría. Identificar el intervalo perdido mediante registro externo protegido de referencias, comprobantes y hojas de taller.
4. Reconstruir diferencias con doble revisión de negocio; revisar efectos externos de eventos pendientes antes de reactivar trabajadores. Cambiar el destino solo con un escritor, probar lectura y escritura controladas, habilitar por módulo y observar. Conservar origen aislado. Documentar pérdida real, duración y acciones correctivas.

### Contingencia en sede y vigilancia

| Falla | Acción inmediata | Responsable y condición de vuelta |
|---|---|---|
| Cable, tarjeta de red, switch, DNS o Internet | Distinguir puesto aislado de caída general probando segundo puesto, red local y API. Usar cable/puerto de repuesto o enlace alterno autorizado. | Soporte verifica conectividad estable y consulta pendientes; caja concilia antes de cobrar de nuevo. |
| Corte eléctrico | UPS dimensionada y ensayada para red y puestos críticos; seguir protocolo eléctrico específico de la máquina. Registrar folios en papel, sin confirmar ventas ni iniciar lotes nuevos. | Encargado verifica energía, red, reloj, equipo y contadores. Supervisor incorpora cada folio numerado una sola vez con segunda revisión. |
| API o base no disponible, disco lleno | Marcar servicio no disponible para escrituras, detener nuevos trabajos, conservar referencias. No borrar WAL ni registros para liberar espacio. | Infraestructura recupera capacidad, verifica primario único, transacciones y retraso de copias. |
| Impresora detenida o sin comunicación | Marcar intento incierto aun cuando el programa de impresión indique envío correcto. | Planta aplica la conciliación de la sección 4. |
| Archivo inaccesible o dañado | Bloquear los lotes afectados y recuperar la versión aprobada. | Diseño comprueba integridad y aprobación antes de liberar. |

Separar comprobación de proceso vivo de disponibilidad para operar. Medir errores, latencia, conexiones, bloqueos, disco, réplica, copias, antigüedad de eventos, controles vencidos y operaciones inciertas. Alertas iniciales: API no disponible 1 min, errores 5xx > 1 % durante 5 min, disco > 80 %, evento sin procesar > 5 min, cualquier duplicado o descuadre. Enviar por canal independiente de la red de planta; probar escalamiento a suplente a los 5 min sin acuse. Mantener guía impresa con contactos, folios y pasos de recuperación.

## 6. Pruebas obligatorias de liberación

Ejecutar en preproducción aislada con PostgreSQL real, dos puestos y datos ficticios. Usar puntos de fallo controlados antes y después del commit, simulador de impresión y ensayo físico supervisado sin poner en riesgo equipos. Por ejecución conservar versión, datos iniciales, acción exacta, marcas de tiempo, referencias, saldos antes/después y resultado anonimizado.

| ID | Fallo provocado | Criterio de aprobación |
|---|---|---|
| F01 | Reconstruir dos entornos vacíos y actualizar uno desde versión anterior | Mismos artefactos, esquema, permisos, cálculos y resultados de venta a entrega; sin pasos manuales ocultos. |
| F02 | Cortar Ethernet antes de enviar, durante la transacción y tras commit antes de recibir respuesta; reiniciar navegador | Estado recuperable desde otro puesto; cero o un efecto según commit, exactamente uno tras completar el reintento autorizado. |
| F03 | Dos cajeros compiten por última unidad, dos ventas por último cupo, dos operarios por máquina; repetir 100 veces | Sin sobreventa, solapamiento ni mezcla de productos; excedente a siguiente plancha compatible. |
| F04 | Terminar API o trabajador entre consumo, evento y respuesta; repetir mensajes y cambiar contenido con misma clave | Sin operaciones parciales ni movimientos duplicados; conflicto explícito al modificar contenido. |
| F05 | Cortar comunicación antes del arranque, durante tiraje y tras terminar antes de registrar; intentar reasignar desde otro puesto | Ningún rearranque automático; demostrar ejemplo de sección 4 y rechazo de acciones antiguas. |
| F06 | Recibir efectivo y perder respuesta, repetir abono, cierre y entrega | Un único asiento y despacho, arqueo exacto, copia de comprobante sin recobro; incertidumbre bloquea cierre. |
| F07 | Revocar perfil durante desconexión; cambiar sede, empresa, etapa o referencia de archivo | API deniega accesos ajenos y registra intento; ninguna modificación indebida. |
| F08 | Perder primario, aislar réplica, agotar espacio y recuperar nodo anterior | Un escritor como máximo, sin confirmaciones perdidas bajo el objetivo acordado; parada controlada si no hay garantía. |
| F09 | Borrar datos y arte de prueba; restaurar a instante anterior sin acceso al entorno original | RPO/RTO medidos, archivos correctos y diferencias conciliadas; cero efectos físicos disparados por la restauración. |
| F10 | Carga al doble del pico medido durante 60 min y un turno completo a carga esperada | Propuesta: p95 de consulta < 1 s y confirmación < 2 s sin contar trabajo físico; cero descuadres o pendientes sin dueño. |
| F11 | Interrumpir migración y volver a versión previa tras ventas nuevas | Reanudación sin duplicar datos; versión compatible conserva ventas posteriores al despliegue. |
| F12 | Recorrido completo por ambas empresas, stock y fabricación, pedido mixto, diseño rechazado/corregido, relevo e incidencia | Paridad con flujos aprobados, una reserva final por cantidad debida, entrega solo con saldo cero. Casos no aprobados bloqueados. |

## 7. Corte y reversión

1. **Antes:** completar [lista de ejecución](todo.md#producción). Dos ensayos de migración con copias autorizadas y protegidas. Inventariar fuentes reales y respaldarlas sin sobrescribirlas; excluir ejemplos Canvas. Si hay registros válidos en navegadores, exportar por puesto, deduplicar con negocio y mapear identificadores. Comparar conteos y totales por empresa, titular, ubicación y SKU, saldos por pedido, caja, reservas, lotes abiertos y archivos.
2. **Día de corte:** designar director del cambio, ventana y hora límite de decisión. Cerrar o documentar cada intento físico, congelar origen, hacer copia final, migrar delta y repetir conciliación. Origen en solo lectura. Probar primero consultas, luego un puesto y una máquina con encargado presente. Ampliar tras un turno conciliado por caja y planta. Evitar doble registro entre sistemas.
3. **Detener inmediatamente** ante duplicado, diferencia inexplicada, acceso cruzado, pérdida de confirmación persistida, dos escritores, imposibilidad de restaurar o impresión incierta sin bloqueo. Aislar el módulo o todo el servicio si afecta integridad compartida. Avisar a responsables y registrar incidente.
4. **Volver:** desactivar función y consumidores, conservar datos y desplegar imagen anterior compatible. Antes de la primera escritura real se puede volver al origen congelado; después, no cambiar a una copia antigua sin reconstruir y conciliar operaciones nuevas. Si hay corrupción aplicar recuperación aislada, no restauración directa sobre la base activa.
5. **Seguimiento:** guardia durante los primeros turnos, revisión al cierre de cada turno durante siete días, informe de incidentes y restauración posterior. Cerrar con aceptación firmada por dirección, caja, planta y responsable técnico: F01–F12 aprobadas, metas verificadas, cero incidencias críticas abiertas y ninguna diferencia sin explicar.

---

# Rediseño NEXUS en React

Referencia visual: `~/Downloads/nexus-prototipo.html`. La fuente de verdad
funcional son las rutas, formularios, permisos y contratos de la aplicación
actual. El HTML es una referencia de diseño, no código para portar literalmente.

## Arquitectura

- Evolucionar `apps/web` sobre React, TypeScript, Vite y React Router. Mantener
  las URLs de los módulos, la carga diferida y los clientes autenticados existentes.
- Usar `AppLayout` para el menú administrativo y una capa común de estilos
  para navegación, encabezados, tablas, formularios y estados. Extraer componentes
  compartidos cuando haya usos concretos. Usar un solo conjunto de iconos.
- Dar a la ficha de catálogo una URL recuperable, por ejemplo
  `/app/catalogo/:productId?seccion=variantes`, sin romper `/app/catalogo`.
  La ruta consume `GET /api/v1/catalog/products/{product_id}` con el mismo
  payload del listado y espera 404 para inexistente/eliminado, según contrato
  coordinado. No usar coincidencias del listado como sustituto de GET.
- Mantener `/login` y `/pos` separados. POS exige sede, correo y contraseña;
  el servidor devuelve el perfil. Cambiar sede requiere cerrar sesión.
- Conservar las políticas actuales de fechas, decimales, COP, imágenes
  privadas y separación por canal. Usar datos de prueba solo en recursos
  aislados; los ejemplos del HTML no pasan al código operativo.

## Orden y puntos de revisión

1. Navegación y ficha de catálogo: validar con el usuario la dirección visual
   en escritorio y móvil antes de trasladarla a otros módulos.
2. Login y POS: validar por Chrome con API real, una cuenta con dos perfiles,
   una sede sin asignación y cambio de sede con credenciales nuevas.
3. Módulos restantes: migrar uno por uno y ejecutar sus pruebas. Después de
   cada grupo, probar la navegación y los flujos con datos ficticios.
4. Cierre: revisar teclado, foco, contraste, estados y regresiones; publicar
   únicamente en la demo aislada para revisión.

## Límites

Este rediseño no incorpora ventas, cobros, caja por sede, publicación pública
ni ejecución de workflows. Usuarios y roles y administración de sedes no se
anuncian como pantallas operativas sin integración verificada. Las secciones
informativas de Ventas, Producción, Consumo y Nómina quedan fuera del menú
principal, con sus rutas existentes preservadas.

## Criterios de diseño y revisión

Aplicar estas referencias como guías de trabajo; NEXUS sigue siendo la
referencia visual y la consola operativa define la densidad.

- **[Taste Skill](https://github.com/leonxlnx/taste-skill):** alinear títulos,
  filtros y tablas en una retícula común; usar una jerarquía tipográfica y un
  solo acento. No trasladar recursos propios de una landing a la consola.
- **[Emil Kowalski](https://github.com/emilkowalski/skills):** mantener
  navegación, búsqueda y escritura inmediatas. Reservar transiciones breves
  para cambios de contexto como abrir un panel, respetar movimiento reducido y
  probar nombres largos, correos extensos y pantallas estrechas.
- **[Impeccable](https://github.com/pbakaus/impeccable):** revisar primero la
  claridad de la ficha de producto y después contraste, foco, desbordamiento y
  estados. Corregir los problemas que impidan operar antes del pulido estético.

Capturar la ficha de Catálogo y el ingreso POS a 1440, 768 y 390 px. Revisar
también con teclado: apertura y cierre del menú, retorno de foco tras un
diálogo y acceso a las acciones de tabla. El navegador y las pruebas de la
aplicación son la evidencia de aceptación; la revisión visual no sustituye la
validación con la API.

## Riesgos

| Riesgo | Cómo se verifica |
| --- | --- |
| Un cambio visual rompe la lógica del módulo | Conservar pruebas y contratos existentes; probar guardado y recarga con API real. |
| Un panel pierde el foco o el menú oculto recibe Tab | Verificar apertura, Escape, retorno de foco y navegación con teclado en móvil y escritorio. |
| Precios, filtros o importes cambian de significado | Comparar datos antes y después del rediseño, incluidas fechas límite y cantidades decimales. |
| Se confunde la sesión POS con la administrativa | Probar ambos accesos y verificar aislamiento con la API. |

Lista ejecutable: [todo.md](todo.md).
