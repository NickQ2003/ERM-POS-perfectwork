# Contexto funcional para rediseñar AdminGranFormato

**PerfectWork · Supercupos | Corte revisado: `db0371b`, 10 de diciembre de 2026**

Este documento describe el producto al que el pedido de diseño llama «NEXUS ERP». La interfaz actual muestra **PerfectWork · Supercupos**. Su propósito es guiar el diseño de operaciones, navegación y permisos sin convertir decisiones pendientes en funciones disponibles.

**Cómo leerlo.** **Conectado** significa que hay interfaz, API y almacenamiento para el alcance indicado. **Experimental** significa que hay código, pero depende de un entorno de prueba o de habilitación explícita. **Parcial** indica que existen componentes de configuración y falta el recorrido completo. **Planificado** describe una intención documentada; no implica una fecha. Cuando las fuentes difieren, los modelos, controladores y pruebas determinan qué hace el sistema hoy; `CONTEXT/` y los planes describen lo que el negocio espera. Los ejemplos son ficticios.

## 1. Contexto general del negocio

El objetivo es que un equipo administre el catálogo, stock y pedidos de dos empresas, venda artículos disponibles y, en un corte posterior, gestione fabricación bajo pedido. La misma variante puede conocerse en la planta, almacenarse en una ubicación y venderse por dos empresas con precios diferentes.

| Pregunta | Respuesta confirmada y consecuencia para la interfaz |
| --- | --- |
| **¿Qué relación tienen las empresas?** | PerfectWork y Supercupos son empresas legal y comercialmente separadas. La misma administración global opera ambas. **PerfectWork** es minorista en `perfectwork_web`; **Supercupos** es mayorista en `supercupos_web`. `pos` es un canal separado, utilizable por la empresa de la sede. |
| **¿Comparten inventario?** | Sí, cuando consultan la misma combinación **titular + ubicación + SKU**. No hay una copia del saldo por empresa/canal. Dos ubicaciones sí pueden tener saldos distintos para el mismo SKU. |
| **¿Pueden vender el mismo producto?** | Sí. El producto y las variantes son compartidos. Una variante se publica por combinación **empresa + canal** y su precio se configura por esa misma combinación. Publicar no crea stock, no garantiza un precio válido y no lanza una tienda. |
| **¿Quién es el titular?** | La titularidad prevista es de la persona natural dueña del stock compartido; no se infiere de la empresa vendedora ni de la sede. Puede existir una ubicación asociada a una empresa, pero eso no cambia al titular. El sistema registra a la persona natural con un nombre; el tratamiento fiscal/documental entre las partes requiere definición. |
| **¿Cada sede fabrica, vende y almacena?** | No consta. El alcance original contempla **una planta y un punto de venta físico**. El modelo de la demo admite varias **sedes POS**, cada una de una empresa y con una ubicación de stock configurada junto al titular. Dos sedes ficticias apuntan al mismo almacén. No existe una matriz implementada de «esta sede fabrica / almacena / vende» ni debe deducirse de esa demo. |
| **¿Se fabrica bajo pedido o para stock?** | Se documenta vender desde stock y fabricar bajo pedido. Hay configuración reutilizable de fabricación y recetas; aún no se ejecutan órdenes. El repositorio no confirma un proceso específico para fabricar anticipadamente y reponer stock. |
| **¿Web y POS operan igual?** | Comparten catálogo y, según el alcance de stock, existencias; tienen precio y publicación independientes. POS exige una sede, cuenta asignada y caja abierta para confirmar y cobrar. Web tiene canales de catálogo y puede etiquetar borradores administrativos; no hay checkout público, recepción automática de pedidos, capturas online ni sesión de caja web. |
| **¿Cómo se manejan pagos, abonos y saldos?** | La demo POS registra **efectivo ficticio** contra un pedido confirmado y una caja abierta de la sede. Admite varios abonos, rechaza sobrepago y exige saldo cero al entregar. La caja administrativa por empresa declara apertura y cierre y no recibe esos abonos. No hay pasarela, factura DIAN, contabilidad ni cuenta por cobrar operativa. |

**Cuándo mostrar selectores:** en POS, elegir **sede al entrar** y mantener visible ese contexto; el servidor deriva empresa, canal y alcance de stock. En la administración, elegir **empresa** para pedidos/caja, **empresa y canal** para publicación, **variante** para precios/receta y **titular, ubicación y SKU** para movimientos manuales. En Fabricación, elegir **ruta base o SKU**. No agregar al cobro selectores que permitan alterar el contexto de la sede.

**Fuentes:** `CONTEXT/00_INSTRUCCIONES_MAESTRAS.md`, `03_SPRINT_2_CATALOGO.md`, `04_SPRINT_2_INVENTARIO.md`, `05_SPRINT_3_POS_VENTAS.md`, `06_SPRINT_3_CAJA_PAGOS.md`, `07_SPRINT_4_PIPELINES.md`, `08_SPRINT_4_BOM_CONSUMO.md` y `10_SPRINT_5_INTEGRACION_TIENDAS.md` dentro de `CONTEXT/`; [`docs/decisiones.md`](docs/decisiones.md) (C-01–C-06, B-01–B-07) y [`docs/pos-por-sede.md`](docs/pos-por-sede.md).

## 2. Usuarios, roles y permisos

| Perfil funcional | Acceso efectivo hoy | Operaciones frecuentes e información que debería priorizar la experiencia |
| --- | --- | --- |
| **Administrador general — `owner` global** | Único propietario de negocio. Gestiona usuarios/roles, empresas, ubicaciones, catálogo, clientes, borradores, inventario, caja administrativa, plantillas, rutas, BOM y sedes. Para operar en POS necesita una asignación POS como cualquier cuenta. | **Prioridad propuesta:** elegir módulo o empresa, atender alertas de configuración y consultar auditoría. El Panel actual solo contiene accesos directos; no tiene indicadores agregados. |
| **Vendedor POS — `cajero` por sede** | En la sede asignada puede consultar catálogo y caja, abrir/cerrar, crear/editar borradores y, con la demo habilitada, cotizar, confirmar, cobrar y entregar. No gana acceso a administración ni al directorio de clientes. | **Actual:** caja del turno, catálogo/stock, borradores y pedidos confirmados. **Prioridad propuesta:** caja primero si está cerrada; si está abierta, buscar artículo o retomar una venta. |
| **Supervisor POS — `supervisor` por sede** | Los endpoints POS revisados admiten `cajero` y `supervisor` para las mismas acciones operativas. No se documenta una autorización exclusiva para aprobar descuentos, reembolsos o movimientos. No confundirlo con supervisor de planta. | Mismo flujo actual. Una vista de incidencias o autorizaciones especiales requiere reglas y permisos adicionales. |
| **Responsable de inventario — propuesto** | No hay perfil delegado para ajustar stock ni consultar esas rutas. Hoy lo realiza el propietario. | Existencias por ubicación, reservas, movimientos y faltantes. Separar consulta de ajuste y de autorizaciones de merma/transferencia. |
| **Operario de fabricación — propuesto** | No hay bandeja, asignación ni cambio de estado ejecutable. El contexto prevé que solo cambie estados de lo asignado, con fecha/hora del sistema. | Órdenes/etapas asignadas, siguiente acción, instrucciones, bloqueo y evidencia, según las reglas de planta por aprobar. |
| **Supervisor de producción — propuesto** | Hoy la configuración de fabricación es del propietario. No existe permiso operativo de liberación, planificación o asignación. | Carga por taller, faltantes, órdenes por iniciar/finalizar y control de excepciones. Separar edición de plantillas de aprobación de una orden. |
| **Responsable financiero — propuesto / lectura parcial** | Se puede delegar `cash:read` global o por empresa donde se aplica. Permite leer **caja administrativa**, no mutarla ni operar una caja POS sin asignación. No hay un rol financiero completo. | Aperturas, cierres y diferencias POS o saldos de pedido solo en las vistas que hoy los exponen. Una conciliación consolidada requeriría alcance y contratos nuevos. |
| **`owner_dev` técnico / roles delegados** | `owner_dev` es opcional y su nombre no concede facultades de negocio. Solo `users:read`, `roles:read` y `cash:read` son delegables actualmente; un rol puede crearse sin permisos para una cuenta solo POS. | El lector ve las consultas concedidas; no diseñar un menú de edición basándose en el nombre del rol. |

**Cómo se configuran:** el propietario crea el rol y sus permisos desde **Usuarios y roles**, luego crea la cuenta con un rol obligatorio. El alta de consola es global; existe asignación por empresa en la API. Los permisos evaluados por la capa general distinguen alcance global/empresa y denegaciones explícitas; la mayoría de módulos de negocio siguen exigiendo propietario global. Las asignaciones POS se gestionan por separado, por **usuario + sede**, con perfil; una persona puede ser cajero en una y supervisor en otra. Revocar la asignación invalida sesiones de esa sede. Consola y POS usan sesiones distintas; cambiar de sede requiere nuevo ingreso. El login de consola valida identidad, no concede automáticamente todos los módulos; el menú actual no filtra toda la navegación por permisos.

**Fuentes:** [`docs/roles-y-consolas.md`](docs/roles-y-consolas.md), [`docs/plan-rutas-fabricacion.md`](docs/plan-rutas-fabricacion.md); `apps/api/app/modules/identity/router.py` (`current_user`, `create_user`, `_permission_assignable`, `permissions_catalog`), `identity/permissions.py`, `identity/seed_owner_dev.py`, `pos/router.py` (`login`, `current_pos`, `revoke_assignment`); migraciones `0027_single_global_owner.py` y `0028_permission_catalog.py`.

## 3. Entidades y navegación contextual

| Entidad | Datos útiles para una pantalla | Tipo y relación |
| --- | --- | --- |
| **Empresa / sede POS / titular / ubicación** | Nombre, empresa vendedora, sede activa, titular y ubicación que abastecen el punto. | Configuración. Una empresa tiene varias sedes; la ubicación puede asociarse a una empresa o quedar compartida. Una sede tiene cero o una configuración de stock. Varios POS pueden señalar al mismo titular–ubicación. |
| **Usuario / rol / permiso / asignación POS** | Identidad, ámbito, permiso efectivo, perfil por sede y revocación. | Configuración de acceso. Usuario–rol y rol–permiso son relaciones mediante asignaciones; usuario–sede tiene una asignación por pareja. Las sesiones son operativas. |
| **Producto / variante / categoría / atributo / imagen** | Nombre, descripción, tipo, SKU, activo, categorías, imágenes. | Catálogo compartido. Producto tiene varias variantes e imágenes. Producto y categoría son muchos-a-muchos. Atributo es únicamente definición global: no hay valores asignados ni generador automático de variantes. |
| **Precio / publicación** | Empresa, canal, monto COP, vigencia y estado publicado. | Configuración comercial independiente. Una variante puede tener varios precios históricos por empresa/canal; una publicación por combinación. |
| **Cliente / pedido / línea** | Nombre del cliente si existe, empresa, canal, sede si POS, fecha, estado de confirmación, SKU, cantidad y precio fijado. | Operativo. Pedido con un cliente opcional y varias líneas; cada línea corresponde a una variante. Borradores de consola pueden llevar cliente; el POS actual no lo solicita en su contrato de creación. |
| **Saldo / movimiento / reserva** | Físico, reservado, disponible, movimiento firmado, motivo, fecha, cantidad y estado de reserva. | Operativo. Un saldo por titular–ubicación–variante. Movimientos y reservas referencian esa misma identidad. Una línea confirmada por stock referencia una reserva; una referencia manual no crea un vínculo con un pedido. |
| **Abono / caja POS / caja administrativa** | Total, pagado, saldo, apertura, abonos, cierre, diferencia y hora de entrega. | Operativo. Un abono pertenece a un pedido y una caja POS; una caja POS pertenece a una sede. Caja administrativa pertenece a una empresa y no recibe los abonos POS. |
| **Plantilla workflow / versión / ruta** | Nombre, etapas, transiciones, defaults, versión fijada, orden de procesos y estados. | Configuración. Una plantilla tiene varias versiones. Una versión se reutiliza en varias rutas. Producto tiene revisiones de base y revisiones por SKU opcional. |
| **BOM / versión / componente** | SKU fabricado, unidad, cantidad por unidad, requerido calculado y versión de receta. | Configuración. Una definición como máximo por SKU; varias versiones selladas. Cada componente referencia un SKU de insumo. No hay relación persistida con una orden de fabricación porque aún no existe esa entidad operativa. |

```mermaid
erDiagram
    EMPRESA ||--o{ SEDE_POS : opera
    EMPRESA o|--o{ UBICACION : puede_asociarse
    SEDE_POS ||--o| ALCANCE_STOCK : configura
    TITULAR ||--o{ ALCANCE_STOCK : identifica
    UBICACION ||--o{ ALCANCE_STOCK : abastece
    PRODUCTO ||--o{ VARIANTE : tiene
    EMPRESA ||--o{ PUBLICACION : ofrece
    VARIANTE ||--o{ PUBLICACION : habilita_por_canal
    VARIANTE ||--o{ PRECIO : cotiza_por_empresa_y_canal
    TITULAR ||--o{ SALDO : posee
    UBICACION ||--o{ SALDO : contiene
    VARIANTE ||--o{ SALDO : cuantifica
    EMPRESA ||--o{ PEDIDO : vende
    SEDE_POS o|--o{ PEDIDO : origina
    CLIENTE o|--o{ PEDIDO : figura_en
    PEDIDO ||--|{ LINEA : contiene
    LINEA }o--|| VARIANTE : solicita
    LINEA o|--o| RESERVA : vincula_al_confirmar
    PEDIDO ||--o{ ABONO : recibe
    CAJA_POS ||--o{ ABONO : registra
    SEDE_POS ||--o{ CAJA_POS : abre
    EMPRESA ||--o{ CAJA_ADMIN : declara
    PRODUCTO ||--o{ REVISION_RUTA : configura
    VARIANTE o|--o{ REVISION_RUTA : personaliza
    REVISION_RUTA ||--|{ PROCESO_EN_RUTA : ordena
    VERSION_WORKFLOW ||--o{ PROCESO_EN_RUTA : se_reutiliza
    PLANTILLA_WORKFLOW ||--o{ VERSION_WORKFLOW : versiona
    VARIANTE ||--o| BOM : tiene_receta
    BOM ||--o{ VERSION_BOM : sella
    VERSION_BOM ||--|{ COMPONENTE : contiene
    VARIANTE ||--o{ COMPONENTE : sirve_de_insumo
```

**Navegación contextual propuesta:** desde un **pedido** mantener encabezado con empresa/canal/sede y acciones; mostrar líneas con nombre/SKU en vez de UUID; ofrecer acceso al cliente si lo hay, y en un confirmado POS ofrecer comprobante y abonos. La reserva está vinculada en el modelo, pero **`OrderView` no devuelve su ID**; no diseñar un enlace navegable que dependa de ese dato hasta acordar una proyección de lectura. La fabricación operativa no es una pestaña disponible. Desde **producto → variante** sí se puede conectar precio, publicación, stock, receta y ruta sin perder el SKU; hoy parte de esa información se consulta cambiando de módulo.

**Fuentes:** `apps/api/app/db/models.py`; `apps/api/app/modules/{catalog,customers,orders,inventory,bom,workflows}/models.py`; `cash/{models,pos_models}.py`, `pos/inventory_models.py`; `orders/router.py` (`OrderView`, `_view`) y `orders/stock_sale.py` (`StockSaleView`).

## 4. Flujos funcionales

### 4.1 Catálogo, categorías, atributos, variantes, imágenes, precios y publicación

1. **Iniciar:** el propietario entra a **Catálogo** para crear un producto. Requiere nombre y tipo (`physical`, `raw_material`, `sellable`); la descripción es opcional. Recupera la ficha por ID y puede editarla o darla de baja. Un producto recién creado no tiene inventario ni una oferta publicada.
2. **Identificar lo vendible:** en **Variantes**, registrar nombre y SKU único. Un duplicado devuelve `409`; entradas inválidas, `422`. Para tintas/acabados, usar variantes explícitas cuando son opciones vendibles; el sistema no deriva automáticamente una variante, máquina o precio por atributos. Las categorías se crean como definiciones y se vinculan a uno o más productos; el vínculo puede retirarse. Los atributos se pueden listar, crear, editar y dar de baja, pero **no se asignan valores a SKU**.
3. **Presentar el producto:** el propietario puede cargar JPEG/PNG privado de hasta 5 MiB, ver la imagen y retirarla. Se comprueban formato, contenido y dimensiones; MIME no admitido `415`, exceso de tamaño `413`, contenido inválido `422`. No hay publicación pública de imágenes ni archivos de arte asociados al pedido.
4. **Configurar la oferta:** elegir una variante. Los formularios de precios muestran las combinaciones fijas de las dos marcas, incluyendo dos POS; para resolver los IDs buscan nombres de empresa reconocidos. Se guarda monto COP y vigencia (`valid_from` opcional, `valid_to` posterior al inicio si se incluye). En el formulario separado de **publicación**, elegir empresa/canal y marcar publicado o no publicado. El backend permite combinaciones válidas de empresa y código de canal; las reglas de marca expresadas en la UI no son una prohibición universal por API.
5. **Comprobar venta:** el POS lista producto y variante activos publicados para su empresa y `pos`. Puede mostrar la variante sin precio usable. El catálogo permite guardar precio cero y registrar vigencias solapadas; **la cotización exige exactamente un precio COP vigente y positivo**, por lo que el solapamiento bloquea cotizar con `409`, incluso con montos iguales. La demo activa había registrado dos vigencias simultáneas para `DEMO-TAR-001` en PerfectWork. Dar de baja el producto/variante retira su visibilidad comercial y conserva historia; no es una devolución ni un ajuste de stock.

**Resultado / módulos:** ficha compartida, variantes identificables y oferta por empresa/canal, conectadas al catálogo de la sede. Fuentes: `catalog/router.py` (`create_product`, `create_variant`, `associate_product_category`, `create_product_media`, `create_price`, `set_publication`, `soft_delete_product`, `soft_delete_variant`), `catalog/prices.py`, `CatalogPage.tsx`, `CatalogDefinitions.tsx`, `test_catalog.py`, `test_catalog_media_http_integration.py`.

### 4.2 Clientes y pedidos en borrador

1. **Cliente:** el propietario registra un **nombre** en el directorio global, puede buscar por nombre, editarlo y dar de baja. No se piden identificación fiscal, correo y dirección. La baja es lógica: ya no se puede seleccionar para pedidos nuevos, pero no elimina los pedidos históricos que lo referencian. No hay pantalla dedicada de detalle de cliente ni reactivación en el recorrido actual.
2. **Borrador de consola:** seleccionar empresa, canal, cliente activo opcional y artículos con `variant_id` y cantidad positiva. La variante y el producto han de estar activos y publicados para la combinación elegida. El borrador no necesita un precio vigente para existir: no cotiza, cobra, confirma ni reserva. El listado usa empresa, estado y filtros de fecha; la pantalla trabaja con borradores. Puede agregar líneas, editar cantidad y quitar una línea dejando al menos una. No hay botón para cancelar el pedido completo ni para enviarlo a una sede. Seleccionar canal `pos` **no le asigna una sede**.
3. **Borrador POS:** cajero/supervisor crea el carrito en la sede activa; el backend deduce empresa/canal y solo permite variantes elegibles. La creación no recibe cliente ni elección manual de sede. Cantidades como cadenas decimales positivas; sin duplicar SKU en la misma solicitud POS. La edición envía la lista nueva y la lista de partida; si otro cambio la hizo obsoleta recibe `409` y debe actualizar. Se puede reintentar con la misma clave y carga sin duplicar.

**Resultado / módulos:** pedido `draft`, retomable en su ámbito. Validaciones habituales: `422` por cliente/variante/cantidad/publicación inválidos, `409` por estado o edición obsoleta, `404` si no existe o queda fuera de la sede donde se consulta POS. Fuentes: `customers/router.py`, `orders/router.py` (`create_order`, `list_orders`, `add_order_item`, `update_order_item_quantity`, `delete_order_item`), `pos/orders_router.py` (`create_pos_draft`, `replace_pos_draft_items`), `CustomersPage.tsx` y `DraftOrdersPage.tsx`; pruebas `test_customers_http_integration.py` y `test_pos_orders.py`.

### 4.3 Venta directa POS, cotización, reserva, abonos y entrega

**Actor e inicio:** `cajero` o `supervisor` asignado. El cliente pide artículos de stock. **Precondiciones de confirmación:** entorno `test`, funciones respectivas habilitadas, sede activa con titular–ubicación, caja abierta, pedido `draft` de esa sede y líneas publicadas, activas, `sellable` sin BOM, con precio único positivo y disponibilidad suficiente. La cotización misma es una lectura y no abre ni exige por sí sola una caja.

| Paso y decisión | Valida y hace el sistema | Qué debe mostrar la interfaz |
| --- | --- | --- |
| **1. Revisar venta** | Lee borrador y precio vigente, calcula líneas y total en COP. Si no hay precio POS único positivo: `409`; si el total de línea no es exacto a centavos, `422`. No persiste una cotización formal ni congela el precio. | SKU, cantidades, precios, total y explicación para resolver el precio si falta. |
| **2. Confirmar y reservar** | Revalida cantidades y precio de la cotización, estado, caja, publicación y stock; obtiene el origen desde la sede. Si cambió, hay que actualizar/cotizar de nuevo. Guarda precio/total históricos y reserva todas las líneas en una transacción: baja el disponible, no el físico. | Resultado **Confirmado, stock reservado**; si hay conflicto, conservar el borrador y mostrar la acción para recuperarse. |
| **3. Registrar abono** | Importe positivo de hasta dos decimales y no superior al saldo. Exige caja POS abierta de la sede; cada abono pertenece a esa caja. Guarda el registro y devuelve total, pagado, saldo y comprobante interno. Si cierra la caja tras un abono, otro abono requiere una caja abierta. | Mostrar saldo y acción **Registrar abono** solo mientras haya saldo. No mostrar medios de pago o reversos que no existen. |
| **4. Entregar** | Con saldo cero, sin entrega anterior y reservas activas completas, consume las reservas, crea salidas de Kardex, disminuye físico y fija `delivered_at`. El servicio de entrega no exige caja abierta; esa condición corresponde a confirmación y abono. Otro intento con clave nueva de una venta ya entregada da `409`; el mismo reintento idempotente puede repetir respuesta. | **Registrar entrega** cuando el saldo sea cero; después, comprobante y fecha de entrega. Es una entrega completa, no envío, picking ni entrega parcial. |
| **5. Cerrar caja** | Calcula esperado = apertura + abonos registrados en esa caja; diferencia = declarado al cierre − esperado. Un cierre no completa pedidos ni libera sus reservas. | Mostrar esperado, declarado y diferencia; mantener el historial visible. |

**Ejemplo ficticio verificado:** apertura 50.000 COP, dos tarjetas a 12.500 COP. Físico/reservado/disponible `100/0/100 → 100/2/98` al confirmar. Abonos de 10.000 y 15.000 dejan saldo cero. Al entregar: `98/0/98`. Declarar cierre 75.000 da diferencia 0. La otra sede puede ver el saldo compartido con su propio precio, pero no esa caja ni ese pedido.

```mermaid
flowchart TD
    S["Ingresar a sede POS"] --> A["Añadir SKU y guardar borrador"]
    A --> Q["Revisar totales y precio vigente"]
    Q --> V{"¿Caja abierta y cotización válida con stock?"}
    V -- "No" --> R["Abrir caja o corregir y volver a cotizar"]
    R --> Q
    V -- "Sí" --> C["Confirmar: fijar precio y reservar"]
    C --> P["Registrar abono en caja de la sede"]
    P --> B{"¿Saldo cero?"}
    B -- "No" --> P
    B -- "Sí" --> E["Entregar: consumir reservas y registrar salida"]
    E --> F["Consultar comprobante y fecha de entrega"]
    P -. "suma al efectivo de su sesión" .-> X["Cerrar caja y comparar efectivo"]
```

**Fuentes:** `pos/orders_router.py` (`quote_pos_stock`, `confirm_pos_stock`, rutas de pagos/entrega), `orders/router.py` (`confirm_stock_order`, `_exact_cop_total`), `orders/stock_sale.py` (`stock_sale_view`, `settle_stock_sale`), `inventory/consumption.py`, `cash/pos_router.py`; `test_order_confirmation_critical.py` (`test_pos_stock_checkout_reuses_order_and_reserves_once`); [`docs/pruebas-demo-docker.md`](docs/pruebas-demo-docker.md).

### 4.4 Movimientos, reservas manuales y dos tipos de caja

| Flujo | Secuencia, validaciones, efectos y errores |
| --- | --- |
| **Inventario / Kardex** | El propietario elige titular persona natural, ubicación y SKU; consulta físico/reservado/disponible y movimientos. Para registrar: tipo, cantidad no cero, motivo y clave de idempotencia. Recepción suma (`+`), salida resta (`−`), ajuste acepta ambos signos; se rechaza dejar físico negativo o consumir saldo reservado (`409`). Resultado: saldo físico y movimiento inmutable con actor, fecha y saldo posterior. Una pérdida solo podría representarse como ajuste con motivo si el negocio lo acepta; no hay flujo de merma ni transferencia atómica. |
| **Reserva manual** | Con el mismo contexto, el propietario aporta cantidad positiva, referencia, motivo y clave. Una reserva activa aparta disponible sin mover físico; insuficiente `409`, función apagada `503`, referencias inválidas `422` o fuente no encontrada `404`. Referencia es texto informativo y única por titular; no enlaza un pedido ni establece vencimiento. **Liberar** devuelve la cantidad completa al disponible; no se libera parcialmente. El circuito de entrega consume reservas de pedido por otra vía. Separar ambos botones y sus efectos. |
| **Caja administrativa** | Propietario elige empresa, declara fondo y más adelante el importe de cierre de esa sesión; una abierta por empresa, rechaza segunda apertura/cierre duplicados no idempotentes con `409`. Consulta delegable por `cash:read` en su ámbito. Registra actor y fechas y no calcula conciliación con abonos POS. |
| **Caja POS** | Cajero o supervisor inicia por sede y declara apertura. Una sesión abierta por sede; apertura/cierre con clave idempotente. Consulta el historial y al cerrar declara el efectivo contado. Cuando el checkout experimental está habilitado, el historial incluye abonos acumulados, esperado y diferencia. Una caja de PerfectWork no se usa en Supercupos aunque compartan stock. Errores principales: `401` sesión inválida, `403` perfil, `404` caja ajena o ausente, `409` estado, `503` función inactiva. |

**Fuentes:** `inventory/router.py` (`availability`, `create_movement`, `create_reservation`, `release_reservation`, `kardex`), `inventory/schemas.py`, `cash/{router,pos_router}.py`, `cash/{models,pos_models}.py`, `test_cash_sessions.py` y `test_pos_inventory.py`.

### 4.5 Fabricación: plantillas, rutas por SKU y recetas

1. **Biblioteca:** el propietario crea una plantilla (nombre, descripción opcional) y una versión. Cada etapa tiene clave técnica única, nombre visible, descripción opcional y `enabled_by_default` (por defecto activo, también al leer versiones anteriores). Selecciona transiciones entre etapas existentes, no repetidas; la regla opcional se almacena, **no se ejecuta**. Resultado: versión inmutable reutilizable; el resumen muestra etapas y conexiones por nombre.
2. **Ruta base:** en **Catálogo → Fabricación**, elegir base y agregar entre 1 y 20 procesos con una versión concreta por plantilla. Ordenar, activar u omitir y revisar la vista previa; las versiones nuevas de una plantilla no se aplican automáticamente. Para cambiar un paso se guarda el ajuste por clave de esa versión. Apagar un proceso lo excluye de la vista efectiva manteniendo orden, versión y ajustes. Quitar lo excluye de la revisión nueva, sin borrar la historia.
3. **Ruta propia:** seleccionar SKU del producto. Si no tiene ruta propia, hereda la base vigente. Al guardar personalización crea una revisión independiente; la primera es v1. Cambiar la base afecta a variantes que siguen heredando, no a las personalizadas. El historial preserva estados/versiones por alcance. No hay botón para volver a heredar desde una ruta propia. Validaciones: variante ajena/no disponible `404`, referencia inválida o plantilla duplicada `422`; el formato de guardado anterior con solo IDs sigue aceptado.
4. **Materiales:** elegir SKU fabricado, registrar uno o más componentes identificados por SKU, cantidad por unidad positiva y unidad explícita. La API crea y sella una versión; las consultas muestran selladas. Elegir versión y cantidad a producir calcula **cantidad por unidad × unidades solicitadas**. No hay conversiones de unidad, mermas, consulta de stock ni movimientos en el cálculo. SKU inexistente `404`, componente inexistente o cantidad inválida `422`. Ejemplo: dos `DEMO-PEN-001` consumen teóricamente 2,2 m de `DEMO-LONA-MP`.

```mermaid
flowchart LR
    W["Plantilla versionada: etapas y conexiones"] --> R["Ruta base: orden y versiones elegidas"]
    R --> I{"¿El SKU tiene ruta propia?"}
    I -- "No" --> H["Hereda la ruta vigente"]
    I -- "Sí" --> C["Aplica su revisión guardada"]
    H --> P["Ver procesos activos y ajustes de etapas"]
    C --> P
    P --> V["Guardar una revisión del alcance elegido"]
    S["Variante del catálogo"] --> B["Receta BOM sellada"]
    B --> M["Simular materiales"]
    V -. "configuración para una fase futura" .-> F["Orden de taller aún no implementada"]
    M -. "resultado teórico" .-> F
```

**Fuentes:** `workflows/router.py`, `workflows/schemas.py` (`WorkflowVersionCreate.validate_structure`), `workflows/product_pipeline.py` (`read_pipeline`, `create_pipeline`), `bom/router.py` (`create_bom_version`, `calculate_bom`), migraciones `0007`, `0008`, `0030` y `0031`; [`docs/plan-rutas-fabricacion.md`](docs/plan-rutas-fabricacion.md); `test_variant_pipeline_inherits_and_overrides_processes_without_mutating_base` en `test_order_confirmation_critical.py`.

### 4.6 Flujos que todavía no pueden operarse de punta a punta

El siguiente cuadro separa **puntos de partida comprobables** de la **secuencia que falta acordar**. Las secuencias orientan entrevistas y prototipos, no representan estados ni contratos vigentes.

| Flujo / actor propuesto | Inicio, precondiciones y recorrido a validar | Resultado esperado y límite hoy |
| --- | --- | --- |
| **Venta bajo pedido — ventas + producción** | Solicitud con especificaciones → precio/fecha prometida → aprobación y anticipo según política → fabricación → cobro/entrega. Confirmar qué datos exige el trabajo, si hay cotización formal, quién aprueba descuentos y cuándo un saldo bloquea liberar o entregar. | Puede configurarse producto/variante/ruta/BOM y existir borrador. La confirmación de stock rechaza variantes con BOM. No existe circuito de anticipo, orden ni entrega de fabricación; no extrapolar el saldo cero de la demo POS a esta política. |
| **Pedido mixto — ventas + inventario + planta** | Un pedido puede llevar varias líneas. Definir cómo distinguir stock y fabricación por línea, si se confirma con un faltante, cobra o entrega por partes y cómo se muestra un progreso agregado. | El borrador multiproducto existe; la confirmación disponible es íntegramente de stock y no implementa ruteo por línea ni entrega parcial. |
| **Venta web — cliente y operador web** | Elegir marca/SKU → checkout → pago o validación comercial → recepción, cumplimiento y seguimiento. Definir autenticación de cliente, visibilidad pública, dirección o retiro, notificaciones y proveedor. | Precios/publicación y canal en borradores son aprovechables. No hay tienda, checkout público, ingestión, pasarela ni seguimiento. El endpoint genérico de confirmación de stock existe únicamente en prueba; no es una tienda. |
| **Orden y ejecución — supervisor/operario** | Preparar una prueba futura que parta de una línea comercial, fije versiones de ruta y BOM al liberar, compruebe materiales, asigne trabajo, registre avances y finalice con salida/entrada según política. Validar pasos reales, responsables, fecha automática, máquina, identificador de impresión, calidad, rechazos y retrabajo. | Hoy solo consulta y configuración. Falta entidad operativa, permisos de planta, transición por asignación, consumo asociado a la orden y entrada de producto terminado. |
| **Compra de insumos — compras/recepción** | Necesidad → proveedor y documento → aprobación → recepción total/parcial y diferencias → registro de existencias. Hace falta validar métodos, documentos y responsables. | Existe recepción manual de inventario con motivo y titular, no proveedores, orden de compra, precios de compra ni cuentas por pagar. |
| **Transferencia, pérdida y merma — inventario / taller** | Definir origen y destino, custodia, aprobación, si el movimiento debe ser atómico y qué ocurre con reservas en tránsito o diferencias de conteo. | Hay movimientos manuales y Kardex. No hay transferencia vinculada, lote, merma industrial ni aprobación por umbral. |
| **Cancelación, devolución y reembolso — ventas/finanzas** | Distinguir antes de confirmar, confirmado sin entregar, entregado y con abonos. Definir autorización, política de dinero, reintegro a stock y trazabilidad. | Quitar una línea de borrador o liberar una reserva manual no cancela la venta. No hay cancelación, devolución ni reverso/abono negativo de venta. |

Fuentes de alcance: `CONTEXT/05_SPRINT_3_POS_VENTAS.md`, `07_SPRINT_4_PIPELINES.md`, `08_SPRINT_4_BOM_CONSUMO.md`, `10_SPRINT_5_INTEGRACION_TIENDAS.md`; [`docs/alcance.md`](docs/alcance.md), [`docs/plan-avance.md`](docs/plan-avance.md) y OpenAPI del corte.

## 5. Máquinas de estados y acciones contextuales

| Entidad o dimensión | Estados reales y transiciones | Acciones y consecuencias |
| --- | --- | --- |
| **Pedido: estado comercial** | Persistidos: `draft` → `confirmed`; no hay transición inversa. `confirmed_at` se guarda al confirmar. | En `draft`, editar dentro del ámbito correspondiente; en POS cotizar si está habilitado. En `confirmed`, no editar líneas. La confirmación reserva stock y fija precios; no indica pago ni entrega. |
| **Pedido: pago** | Derivado de registros, sin enum `paid` ni estado en el abono. **Sin abonos**: pagado 0. **Parcial**: `0 < paid < total`. **Saldado**: `balance = 0`. | Cada abono en la venta de prueba exige pedido confirmado pendiente de entrega, caja POS abierta, importe positivo y sin sobrepago. El saldo se calcula como `total − paid`; no hay pendiente de pasarela, fallido, reembolso ni edición del abono. |
| **Pedido: entrega** | Persistida en `delivered_at`, inicialmente nula. Tras entrega pasa a una fecha y `status` sigue `confirmed`. | Con saldo cero y reservas consumibles se habilita el registro. Si el saldo es positivo o ya se entregó, no ofrecer la acción. «Listo para entregar» es una etiqueta útil, no un estado persistido y el servidor aún comprueba reservas. |
| **Producto y variante** | `is_active` y `deleted_at` son distintos. Vienen activos; la API permite inactivar con `PATCH` o hacer baja lógica con `DELETE`. La baja lógica no tiene restauración expuesta. | Inactivar producto desactiva variantes y publicaciones. Cambiar `is_active` de un producto a `true` no reactiva automáticamente sus variantes/publicaciones. Reactivar variante por API requiere producto activo. La baja de la UI usa `DELETE`; no presentarla como reversible. |
| **Publicación y precio** | Publicación `is_published` por combinación empresa/canal. Precio «futuro», «vigente» o «vencido» se deriva de fechas; «precio no usable» también puede significar cero o varios vigentes. | Publicar/retirar y registrar un precio son acciones diferentes. La visibilidad efectiva requiere activos y publicados. No mostrar «vendible» si la cotización carece de precio único positivo. |
| **Cliente** | En uso o dado de baja por `deleted_at`. | Editar/buscar mientras está activo; después se excluye de nuevas selecciones y del detalle activo. El pedido anterior conserva el vínculo. |
| **Reserva** | Persistidos: `active` → `released` (liberación), o `active` → `consumed` (entrega POS). Sin expiración automática ni liberación parcial. | Liberar restituye disponible; consumir disminuye físico y genera movimiento. El listado administrativo filtra activas/liberadas, y su esquema declara solo esos dos valores: no usarlo como historial de consumidas. Para el rediseño, no prometer un listado completo de reservas sin ampliar el contrato. |
| **Caja administrativa y caja POS** | Cada una persiste `open` → `closed`; no hay reapertura del mismo registro. Los ámbitos son empresa y sede, respectivamente. | Con abierta, el rol habilitado declara cierre; en POS se puede cobrar en esa sesión. Cerrada queda en historial. `expected_cash_amount` y `closing_difference` POS se calculan en la lectura cuando se habilita checkout, no son estados. |
| **Workflow, ruta y BOM** | Revisiones numeradas, no estados de trabajo. Una versión de plantilla es inmutable; una ruta guarda interruptores; la BOM se sella al crearse y se consulta sellada. Herencia es el resultado de resolver base vs. SKU, no un estado de producción. | Consultar o crear revisiones nuevas. Ninguna ejecuta una orden. «Activo/Omitido», «por defecto/manual» describen configuración de un proceso/paso, no progreso de un operario. |
| **Orden de fabricación** | **No hay** entidad ni estados persistidos en este corte. | «Lista», «En proceso», «Pausada», «Aprobada», «Rechazada», etc., requieren definición de planta y un contrato. No habilitar acciones de taller en un prototipo que pretenda representar la aplicación actual. |
| **Usuario, sede, asignación y sesión** | Cuenta/sede/asignación tienen vigencia activa o revocada/inactiva según entidad. Las sesiones se invalidan por logout, expiración y cambios relevantes de acceso. | Puede reasignarse una persona al POS sin revivir sesiones revocadas. `401` requiere volver a ingresar; `403` indica falta de permiso. |

```mermaid
stateDiagram-v2
    [*] --> Borrador
    Borrador --> Confirmado : Confirmar con precio válido y reservar
    state Confirmado {
        [*] --> SaldoPendiente
        SaldoPendiente --> SaldoPendiente : Abono parcial
        SaldoPendiente --> SaldoCero : Registrar el importe restante
        SaldoCero --> Entregado : Consumir reservas y fijar fecha
    }
```

En ese diagrama **solo `draft` y `confirmed` son estados del pedido**; los estados internos ilustran la elegibilidad de la venta POS. Son exclusivamente visuales el carrito sin guardar, edición, cotización abierta, envío en progreso, errores, panel seleccionado y etiquetas como «Listo para entregar». Fuentes: `orders/{models,stock_sale}.py`, `inventory/{models,consumption,schemas}.py`, `catalog/router.py` (`patch_product`, `patch_variant`, `soft_delete_*`) y `cash/{models,pos_models}.py` bajo `apps/api/app/modules/`.

## 6. Reglas de negocio que el diseño debe preservar

- **Separar alcance de identidad, operación y stock.** Empresa identifica al vendedor; sede identifica el POS y su caja; ubicación identifica el lugar; titular identifica propiedad. Compartir un saldo no comparte caja, pedido ni precio.
- **El backend decide elegibilidad y permisos.** POS toma sede/empresa de la sesión. Un usuario autenticado puede recibir `403`. La consola no debe asumir que todas sus pantallas están autorizadas porque el usuario inició sesión; no esconder un botón como única protección.
- **Catálogo y precio tienen controles independientes.** Un SKU activo y publicado puede estar agotado o sin precio válido. La vigencia se evalúa con inicio inclusivo y fin exclusivo si existe. Reconfirmar un precio si cambió; nunca recalcular el histórico de una venta confirmada con tarifas actuales.
- **Saldo e inventario no se infieren en el cliente.** Disponible = físico − reservas activas del mismo titular/ubicación/SKU. El borrador no afecta saldos; confirmar aparta; liberar desocupa; entregar hace la salida. Si dos operaciones compiten, la respuesta del servidor prevalece. Un fallo al confirmar no debe verse como una confirmación parcial.
- **Una reserva de venta no se debe tratar visualmente como una reserva manual.** El listado de activas no distingue el origen y el endpoint general de liberación comprueba estado, no si la reserva pertenece a una línea. Si se libera una reserva vinculada a un pedido, la entrega puede quedar bloqueada. El diseño debe pedir un origen visible y una política de liberación antes de unificar ambas operaciones.
- **Mantener dinero y cantidades en decimal.** Exponer cantidades hasta seis decimales en los contratos pertinentes y dinero hasta dos. No aplicar redondeos que cambien la cotización. Las fechas tienen zona horaria, aunque el frontend debe mostrarlas de manera local y comprensible. El filtro actual de pedidos traduce fechas a fronteras UTC; no presentarlo como día local sin validar esa semántica.
- **Conservar el contexto de reintento.** En operaciones con idempotencia, reenviar la misma clave solo para la misma intención/carga. Un conflicto debe guiar a revisar estado vigente, no a crear otra venta automáticamente. Las claves de POS, pedidos administrativos y caja se envían como `Idempotency-Key`; movimientos y reservas manuales la reciben en el cuerpo.
- **No mezclar ámbitos de caja.** Abonar exige una caja POS abierta en la sede y se contabiliza en esa sesión; no en caja administrativa. El cierre registra lo contado y una diferencia declarativa, no una conciliación bancaria ni facturación. El contrato POS exige apertura/cierre no negativos; la caja administrativa admite importes declarados con signo. No equiparar esa diferencia técnica con una política de caja real aprobada.
- **Separar trabajo, materiales y pedido.** Ruta dice qué procesos/pasos usar; BOM dice qué insumos y cantidades teóricas; pedido dice qué se vende. Guardar ruta o receta no mueve stock, no reserva materiales y no crea una orden. Una variante con BOM no puede confirmarse por el flujo experimental de stock.

**Fuentes:** `apps/api/app/modules/catalog/prices.py`, `orders/{router,stock_sale}.py`, `inventory/router.py`, `cash/pos_router.py`, `identity/permissions.py`, y `apps/web/src/pages/DraftOrdersPage.tsx` (filtros de fecha).

## 7. Contratos API para el rediseño

**Base:** `/api/v1` en el mismo origen de la web. Las rutas siguientes omiten ese prefijo. `{...}` representa un identificador, usualmente UUID; los números de revisión son enteros. **O** = propietario global con sesión de consola; **P** = `cajero`/`supervisor` con sesión POS activa y funciones del piloto habilitadas; **L** = permiso de lectura indicado. «I» = `Idempotency-Key` requerido en el encabezado; las reservas/movimientos usan clave en JSON. Éxito de consulta/cambio normalmente `200`, alta `201`, retiro sin cuerpo `204`, salvo la respuesta declarada por cada endpoint, incluida la repetición idempotente.

| Operación | Método y ruta | Entrada → salida funcional | Acceso y respuestas que importan |
| --- | --- | --- | --- |
| **Sesión administrativa** | `POST /auth/login`; `GET /auth/me`; `POST /auth/logout` | Credenciales en ingreso → token Bearer, vencimiento e identidad; consulta → ID y correo; logout sin cuerpo. | Ingreso público; resto requiere sesión administrativa. `401` inválida, `429` límite, `503` dependencia. |
| **Empresas, titular y ubicación** | `GET/POST /companies`; `GET /inventory/owners`; `GET /inventory/locations`; `POST /owners`; `POST /locations` | Listas de referencia; altas con nombre de empresa/ubicación o `display_name`; ubicación admite `company_id` opcional. → ID y datos de entidad. | O para alta e inventario; `GET /companies` también sirve a lector de caja según ámbito. `409` duplicidad de alcance; `422` empresa no válida al crear ubicación. |
| **Usuarios y roles** | `GET/POST /users`; `PATCH/DELETE /users/{user_id}`; `GET/POST /roles`; `PATCH/DELETE /roles/{role_id}`; `GET /permissions/catalog` | Alta de cuenta: email, contraseña, `role_id`; actualización parcial de cuenta por API; alta de rol: nombre, descripción y `permission_ids`; catálogo indica `assignable`. → identidades, roles y permisos permitidos. | O para administración; `users:read` y `roles:read` para sus consultas. `403` privilegios, `409` duplicado/conflicto, `422` rol/permiso inválido. El frontend actual no invoca `PATCH /users/{user_id}`. |
| **Concesiones y asignaciones de consola** | `GET/POST /users/{user_id}/roles`, `/roles/{role_id}/permissions`; `DELETE /users/{user_id}/roles/{assignment_id}`, `/roles/{role_id}/permissions/{grant_id}` | Rol o permiso e información de alcance → asociaciones paginadas o modificación. | O para consultar y mutar estas asociaciones; los permisos delegados `users:read` y `roles:read` habilitan los listados generales correspondientes. |
| **Sedes y alcance** | `GET /pos/sites`; `GET /pos/admin/sites`; `POST /pos/sites`; `DELETE /pos/sites/{site_id}`; `GET/POST /pos/sites/{site_id}/assignments`; `DELETE /pos/sites/{site_id}/assignments/{assignment_id}`; `GET/PUT /pos/inventory/sites/{site_id}/stock-scope` | Sede: empresa/nombre; asignación: usuario/perfil; stock: titular/ubicación. → sedes, asignaciones, ámbito, o revocación. | Descubrimiento de sedes activas es público; resto O. `404` sede/asignación ausente; `422` titular no natural/ubicación no válida. |
| **Sesión POS** | `POST /pos/auth/login`; `GET /pos/auth/me`; `POST /pos/auth/logout` | `site_id`, email, contraseña → token/vencimiento, sede y perfil. `me` devuelve sede/perfil; el frontend recibe ambos del login y no llama `me` para entrar. | Ingreso público con comprobación de asignación. Sesión distinta a consola; `401` también si se revoca, expira o la sede deja de estar activa. |
| **Productos y variantes** | `GET/POST /catalog/products`; `GET/PATCH/DELETE /catalog/products/{product_id}`; `GET/POST /catalog/products/{product_id}/variants`; `PATCH/DELETE /catalog/variants/{variant_id}` | Búsqueda/paginación o nombre, tipo y descripción; nombre y SKU para variante. → lista `{data,page,page_size,total}`, ficha/variante o baja. | O; `404` objeto no disponible, `409` SKU duplicado, `422` campos inválidos. |
| **Metadatos del catálogo** | `GET/POST /catalog/categories`, `/catalog/attributes`; `PATCH/DELETE /catalog/categories/{item_id}`, `/catalog/attributes/{item_id}`; `GET /catalog/products/{product_id}/categories`; `PUT/DELETE /catalog/products/{product_id}/categories/{category_id}` | Nombre/descr. y vínculos por ID → definiciones o categorías asociadas. | O. La vinculación no asigna atributos; categorías no aptas `404`. |
| **Imágenes privadas** | `GET/POST /catalog/products/{product_id}/media`; `GET /catalog/products/{product_id}/media/{media_id}/content`; `DELETE /catalog/products/{product_id}/media/{media_id}` | Bytes con `Content-Type: image/png` o `image/jpeg` → metadatos, contenido binario o retiro. | O; `404` por medio fuera de producto, `413/415/422` en carga inválida. |
| **Oferta** | `GET/POST /catalog/variants/{variant_id}/prices`; `PUT /catalog/variants/{variant_id}/publication` | Precio: empresa, canal, monto, fechas → historial/registro; publicación: empresa, canal, `is_published` → estado de la combinación. | O; `422` de validación. Cotización puede dar `409` si el precio que se guardó no es único y positivo. |
| **Cliente** | `GET/POST /customers`; `GET/PATCH/DELETE /customers/{customer_id}` | Nombre o filtro/paginación → directorio con totales, cliente o baja. | O; `404` ausente/dado de baja; `422` nombre inválido. El detalle GET existe aunque la UI edite desde la lista. |
| **Borrador administrativo** | `GET/POST /orders`; `GET /orders/{order_id}`; `POST /orders/{order_id}/items`; `PATCH/DELETE /orders/{order_id}/items/{item_id}` | Empresa/canal/cliente opcional/líneas; consulta por empresa, estado y fechas; edición por cantidad. → pedido/lista/línea. | O; I en escrituras. `422` variante no apta/entrada; `409` estado, última línea o clave incompatible. |
| **Confirmación administrativa de stock** | `POST /orders/{order_id}/confirm-stock` | `allocations`: una por línea con `item_id`, `owner_party_id`, `location_id` → pedido confirmado con precios. | O + I + `test` y función habilitada; no está conectada al formulario de borradores. `409/422/503` por stock, datos o función. |
| **Catálogo POS** | `GET /pos/inventory/catalog` | `limit`, `offset`; sede implícita → `items` con SKU, nombre, precio o nulo, físico/reservado/disponible y disponibilidad de checkout. | P; `409` ámbito de stock ausente, `503` función no habilitada. |
| **Borrador POS** | `GET/POST /pos/orders`; `GET /pos/orders/{order_id}`; `PUT /pos/orders/{order_id}/items` | `items` con SKU vía `variant_id` y cantidad decimal como texto; `expected_items` al reemplazar. → pedido o lista (`status=confirmed` para confirmados). | P + I en escrituras; `404` fuera de sede, `409` obsoleto, `422` líneas inválidas. |
| **Cotizar / confirmar POS** | `GET /pos/orders/{order_id}/stock-quote`; `POST /pos/orders/{order_id}/confirm-stock` | Cotización → `items` con `item_id`, `quantity`, `unit_price`, nombre/SKU, total y moneda. Confirmación recibe IDs, cantidades y precios de la propuesta → `confirmed`, fecha y precios históricos. | P + checkout experimental; I al confirmar. `409` precio, caja, stock o cotización cambió; `422` artículos no aptos. |
| **Abonar / comprobante / entrega** | `GET /pos/orders/{order_id}/stock-sale`; `POST /pos/orders/{order_id}/payments`; `POST /pos/orders/{order_id}/deliver-stock` | Pago recibe `amount`; entrega no requiere datos de negocio adicionales. → `total`, `paid`, `balance`, `payments[]` y `delivered_at`. | P + checkout experimental; I en escrituras. `409` saldo, caja, reserva o entrega anterior. |
| **Inventario** | `GET /inventory/availability`, `/inventory/kardex`; `POST /inventory/movements`; `GET/POST /inventory/reservations`; `POST /inventory/reservations/{reservation_id}/release` | Consultas por `owner_party_id`, `location_id`, `variant_id`; movimientos con tipo, cantidad, motivo y clave; reserva añade referencia y cantidad; liberación recibe clave. → saldos, movimientos o reserva. | O. `409` saldo insuficiente o conflicto; `422` cantidades/signo/titular; `503` reservas inactivas. |
| **Caja administrativa / POS** | `GET/POST /cash/sessions`, `/pos/cash/sessions`; `POST /cash/sessions/{session_id}/close`, `/pos/cash/sessions/{session_id}/close` | Administración: empresa; POS: sede dada por sesión. Abrir/cerrar con monto declarado. → historial paginado y detalle; POS expone totales/diferencia en lectura con checkout. | Lectura administrativa L `cash:read`, escritura O; POS P. I al abrir/cerrar. `404` caja no encontrada, `409` estado, `503` piloto inactivo. |
| **Plantillas / versiones** | `GET/POST /workflow-templates`; `GET /workflow-templates/{template_id}`; `GET/POST /workflow-templates/{template_id}/versions`; `GET /workflow-templates/{template_id}/versions/{version_number}` | Nombre/descr. o `{steps,transitions}` → plantilla o revisiones. | O; `404` inexistente, `422` claves/transiciones inválidas. |
| **Ruta base / por SKU** | `GET/POST /catalog/products/{product_id}/production-pipeline` | `variant_id` opcional; `version` para historial. POST `processes` con versión, `enabled` y `step_overrides`; alternativa antigua `workflow_version_ids`. → `version`, `inherited`, procesos y pasos; GET puede devolver `null`. | O; `404` variante ajena/revisión inexistente, `422` proceso o paso inválido. |
| **BOM** | `GET /bom/variants/{variant_id}`; `GET/POST /bom/variants/{variant_id}/versions`; `GET /bom/versions/{version_id}`; `POST /bom/versions/{version_id}/calculate` | Componentes `{variant_id,quantity,unit}` o cantidad a producir → receta/versión sellada o requerimientos teóricos. | O; `404` SKU/versión no recuperable, `422` componente/cantidad inválida. |
| **Auditoría** | `GET /entities/audit`; `GET /audit/operations` | Filtros de tipo/acción, periodo, paginación y ámbito donde aplique → eventos con entidad, actor y fecha. | O; listas de consulta, no edición. No equivalen a un tablero de métricas. |

**Estados HTTP transversales:** `401` sesión, `403` autorización, `404` recurso no disponible, `409` estado o conflicto, `422` información inválida, `429` límite de autenticación, `503` función/dependencia fuera de servicio. El servidor identifica fallos en un objeto `error` con `code`, `message`, `details`, `status_code` y `correlation_id`. El cliente actual a menudo mapea por estado a textos genéricos: para mover al usuario a la acción correcta, hay que preservar el contexto del error y no asumir que todo `409` significa lo mismo.

**OpenAPI:** verificado desde la API Docker directamente: OpenAPI **3.1.0**, **80 rutas** incluyendo salud y `service-info`. Se genera en `/openapi.json` del **servicio de API**. Con el Compose de raíz, si se publica el puerto de API, la URL es `http://127.0.0.1:8000/openapi.json`. En la demo aislada, ese archivo no se sirve a través del Nginx de la web: abrir `/openapi.json` en el puerto de frontend devuelve la SPA, no el contrato. Para extraer solo el esquema sin datos: `docker exec nexus-venta-demo-api-1 python -c 'import urllib.request, sys; sys.stdout.buffer.write(urllib.request.urlopen("http://127.0.0.1:8000/openapi.json").read())' > openapi.json`. No hace falta una cuenta ni compartir datos para exportar este contrato local. Algunos guardas/flags y errores de negocio solo se ven en el código y en las pruebas.

**Fuentes:** `apps/api/app/api/v1/router.py`, `app/main.py`, `app/core/errors.py`, routers bajo `app/modules`; `apps/web/src/auth/{auth.tsx,pos-access.ts,pos-cash.ts,pos-drafts.ts,pos-request.ts}`.

## 8. Frontend actual y condiciones conocidas de uso

**Arquitectura:** SPA en `apps/web`, React 19, TypeScript, Vite y React Router. `/` es portada pública, `/login` autentica la consola, `/app` protege sus pantallas y `/pos` maneja sesión operativa propia. Navegación administrativa con cabecera, menú lateral agrupado y botón de menú en pantallas estrechas. Nginx sirve el frontend y reenvía `/api/` al servicio backend. Las sesiones del frontend se mantienen en memoria; recargar puede exigir ingreso de nuevo. No hay un selector global de empresa. La API valida acceso; el menú ofrece enlaces comunes.

| Pantalla | Contenido y conexiones actuales |
| --- | --- |
| `/app` | Panel estático con accesos a catálogo, inventario, borradores y caja. No calcula métricas, tareas ni alertas por rol. |
| `/app/catalogo` y `/app/catalogo/{productId}?seccion=...` | Lista/búsqueda, formularios y ficha con `datos`, `variantes`, `precios`, `imagenes`, `fabricacion`. Fabricación enlaza a workflow y BOM; son pantallas externas a la ficha. |
| `/app/clientes`, `/app/pedidos-borrador` | Formularios y tablas en la misma pantalla. Cliente se selecciona desde el borrador. Pedidos trabaja inline: ID, estado, canal, cantidades y edición; no hay ficha administrativa contextual completa. |
| `/app/inventario`, `/app/caja` | Selectores de ámbito, tablas paginadas y formularios de movimiento/reserva o apertura/cierre; son operaciones y contextos distintos. |
| `/app/workflows`, `/app/bom` | Biblioteca con editores de etapa y transiciones; lista de versiones, componentes y simulación. |
| `/app/configuracion`, `/app/usuarios-roles`, `/app/sedes-pos` | Entidades/auditoría, altas de roles/cuentas, asignaciones y configuración de stock POS. |
| `/pos` | Selección de sede y login; caja, catálogo, carrito, borradores, confirmados, comprobante, pagos y entrega concentrados en una pantalla. `PosPage`, `PosDraftsPanel` y `PosStockSales` separan responsabilidades en código. |
| `/app/ventas`, `/app/produccion`, `/app/consumo`, `/app/nomina` | Rutas directas de marcador, fuera del recorrido habitual del menú; no son módulos operativos. La venta está en `/pos` y la configuración de producción en la ficha del producto. |

**Componentes y estilos:** `AppLayout` y `AccessLayout`, páginas bajo `apps/web/src/pages/`, estado React y clientes `useAuth`/POS; paneles, etiquetas, botones, avisos, tablas, listas, diálogos y recursos de foco accesible. Los tokens y estilos reutilizados están en `src/styles/global.css`, `pages/console-pages.css`, `pages/manufacturing.css` y CSS de layout/POS. Hay estilos adaptativos y nombres accesibles en varios controles, no una biblioteca de componentes exhaustiva ni una certificación de accesibilidad. Algunas pantallas exponen UUID, tipos, códigos de canal y fechas ISO como texto operativo. Hay distintos contratos de paginación (`page/page_size` y `limit/offset`) y estados de carga/error por pantalla.

| Condición real solicitada | Evidencia encontrable / información que falta |
| --- | --- |
| **Dispositivos y monitores** | Se verificaron recorridos a **390 px** y pantallas a **768/1440 px** en distintos cortes de prueba. Eso no identifica hardware, resolución, teclado o táctil del personal. |
| **Experiencia del personal y tareas frecuentes** | No hay entrevistas, mediciones de tareas ni observaciones por puesto en el repositorio. Caja, catálogo e inventario son flujos demostrados, no un ranking de frecuencia real. |
| **Tamaño de catálogo y tráfico** | El contexto de infraestructura propone **5–20 administrativos concurrentes**, catálogo pequeño/mediano y carga web baja, por validar. No hay recuentos reales de SKU, pedidos diarios, horas pico o latencia de red de la sede. |
| **Impresoras y lectores** | El comprobante interno existe; no hay integración con impresora de tickets, lector de códigos, etiquetas, equipos de taller ni una marca de hardware comprometida. |
| **Errores frecuentes** | Con la demo se observó un precio solapado que bloquea cotización, y los tests cubren cantidades inválidas, permisos, sobrepago, stock insuficiente y conflictos de edición. No consta que sean los errores más frecuentes del personal real. |
| **Identidad visual** | La UI usa PerfectWork · Supercupos y estilos compartidos. No consta un manual visual aprobado, kit de logotipos, colores oficiales por empresa ni requisitos de personalización. |

**Fuentes:** en `apps/web/`, `src/app/routes.tsx`, `src/app/modules.ts`, `src/layouts/AppLayout.tsx`, `src/pages/{DashboardPage,ModulePage,PosPage,PosDraftsPanel,PosStockSales}.tsx`, `src/auth/auth.tsx` y `nginx.conf`; [`docs/plan-avance.md`](docs/plan-avance.md) y `CONTEXT/14_INFRAESTRUCTURA_CAPACIDAD.md`.

## 9. Estado de implementación y contradicciones

| Clasificación | Qué incluye |
| --- | --- |
| **Implementada y conectada** | Acceso administrativo, directorio de clientes, productos/variantes/categorías, imágenes privadas, precio/publicación por canal, borradores de consola, movimientos/Kardex, sesiones declarativas, configuración de entidades/auditoría, rutas de fabricación versionadas y simulación BOM. Código conectado no equivale a aprobación para operar con datos reales. |
| **Parcialmente implementada** | Atributos solo como definiciones, permisos administrativos delegados limitados, dashboard sin KPIs, canales web sin checkout, fabricación sin ejecución, finanzas sin conciliación comercial global. |
| **Experimental** | POS por sede, caja/stock/borradores sujetos a flags; checkout de stock, abonos en efectivo, entrega y conciliación demo **solo en `test`** con configuración. El endpoint de confirmación administrativa de stock es experimental y no está en el recorrido de consola. |
| **Planificada** | Órdenes de taller, asignaciones, consumo y producto terminado; venta bajo pedido y mixta; seguimiento de tienda y nómina administrativa limitada como alcance condicionado. Reglas y prioridades aún por validar. |
| **No implementada en este corte** | Tiendas públicas, pasarela, DIAN, compras/proveedores, despacho externo, devoluciones y reembolsos, transferencias atómicas y nómina operativa. |

**Contradicciones y evidencia:**

- `apps/web/README.md` describe un Sprint 1 sin login y pantallas vacías; `README.md` aún dice que el shell no consume API. Son descripciones históricas. Las rutas, clientes HTTP y pruebas del frontend demuestran lo contrario para los módulos enumerados.
- Algunas entradas de `app/modules.ts` aún muestran sprints/estados históricos y existen rutas de marcador. El módulo de taller no se vuelve operativo por existir `/app/produccion`.
- `docs/decisiones.md` y cortes iniciales de `docs/plan-avance.md` hablan de reservas/pagos ausentes o de un POS sin confirmación. Cortes posteriores y código demuestran **reservas y venta de stock ficticia**. Esto no aprueba venta, cobro o conciliación reales.
- La guía Docker todavía menciona **Variante para la receta** y **Guardar nueva versión** en Fabricación. En el corte actual se usa **Editar ruta para** y **Guardar ruta base** o **Guardar ruta de la variante**.
- El MVP original habla de una planta y un punto de venta físico; las dos sedes del seed demuestran separación de ámbito, no dos tiendas físicas confirmadas.
- El catálogo de permisos enumera más acciones de las que se pueden delegar. La pantalla y el diseño deben ajustar acceso al backend efectivo.
- Las pruebas del backend comprueban la competencia por stock incluso con canales web por el endpoint de confirmación de prueba; **eso no prueba recepción de pedidos online ni un checkout público**.
- La migración `0029_pos_stock_sale.py` añade abonos/entrega y el estado `consumed`; `ReservationListView` y los filtros del listado administrativo admiten solo `active` y `released`. Una lectura de reservas consumidas requerirá revisar ese contrato, en lugar de inferir que el historial de Inventario ya las muestra.

**Validación disponible:** última ronda reportada del mismo corte: **195 pruebas backend y 120 frontend**, prueba de venta POS a 390 px, recorridos de administración, fabricación por variante/BOM y permisos en una base aislada. Las comprobaciones de lint/formato global señalaron migraciones históricas y `auth-context.ts`; tipado y build pasaron. Esa evidencia no es un benchmark de rendimiento, una auditoría integral de accesibilidad ni una prueba con operadores reales.

## 10. Oportunidades UX/UI

| Problema observable | Propuesta compatible con el sistema actual |
| --- | --- |
| **El POS concentra demasiadas operaciones en una sola vista.** | Organizar por la tarea: **Abrir caja → Armar pedido → Revisar y reservar → Cobrar → Entregar**. Tener visibles sede, caja y saldo; priorizar una acción válida. Permitir retomar borradores/confirmados sin abandonar la sede. |
| **El usuario debe interpretar varios estados y códigos técnicos.** | Separar **Pedido**, **Pago** y **Entrega** como dimensiones. Ejemplos: «Confirmado · 15.000 COP por cobrar · No entregado», o «Confirmado · Saldado · Entregado». Mostrar nombre/SKU y ocultar UUID detrás de un detalle técnico. |
| **Catálogo, oferta y stock se confunden.** | Distinguir **Activo**, **Publicado en canal**, **Precio usable** y **Disponible**. Agrupar precios/publicación por empresa/canal, explicar fecha de vigencia y señalar solapamientos. Resolver corrección o reemplazo de precio con una decisión de backend; la UI no debería prometer que puede editar una vigencia si no existe esa operación. |
| **La selección de contexto se repite.** | Persistir visualmente empresa en caja/pedidos, sede en POS y titular–ubicación en Inventario. Si el usuario cambia de contexto con edición pendiente, pedir confirmación. No trasladar un permiso o saldo a un ámbito distinto solo por conservar filtros. |
| **Los módulos relacionados obligan a volver al menú.** | Enlazar desde producto/SKU a ficha, ruta, receta y existencias preservando selección cuando el contrato lo permita. En pedidos aprovechar comprobante y abonos; cualquier enlace a reserva, fabricación o detalle consolidado debe basarse en datos disponibles o en una extensión explícita. |
| **No se distingue configuración del trabajo operable.** | La ficha dice **Ruta base / Ruta del SKU**, muestra «Hereda» o «Personalizada» y distingue el proceso omitido de una etapa omitida. Separar el historial de la versión vigente y el cálculo BOM del saldo real. No rotular como «Liberar orden» un guardado de configuración. |
| **Navegación uniforme para permisos distintos.** | Diseñar un inicio del propietario y otro centrado en tareas POS. Para lectores delegados, mostrar solo consultas respaldadas por su permiso; adaptar un futuro portal de taller cuando existan asignaciones y un contrato de capacidades. |
| **Los errores son genéricos o llegan después de varios pasos.** | Guiar la recuperación: reingresar por `401`; explicar `403`; ante stock, vigencia o cambio de borrador, mantener el contexto, actualizar datos y ofrecer volver a cotizar. Evitar repetir confirmación o abono con otra clave automáticamente. |

**Orden de diseño propuesto:** primero probar un recorrido POS completo con datos ficticios, luego ficha de producto → variante → precio/stock/ruta, después navegación por rol y unificar patrones de lista, selector contextual, errores, vacíos y formularios. Validar teclado, táctil, contraste y comprensión de estados con usuarios. Prototipar los módulos futuros como tales.

## 11. Preguntas pendientes para negocio y usuarios

| Tema | Preguntas que no resuelve el repositorio |
| --- | --- |
| **Organización y propiedad** | ¿Cuántos puntos físicos, talleres y almacenes habrá en el piloto? ¿Qué actividades permite cada sede? ¿Puede una venta usar otra ubicación? ¿Quién y con qué documentos acredita la propiedad y los movimientos interpartes? |
| **Precios, surtido y pedidos** | ¿Cómo se cotizan dimensiones, materiales, volumen o trabajo a medida? ¿Quién autoriza descuentos y sustituciones? ¿Cómo se reemplaza un precio vigente, y qué sucede con cotizaciones anteriores? ¿Qué pedidos pueden vincular/desvincular cliente, dividirse, confirmarse con faltantes o entregarse parcialmente? |
| **Fabricación** | ¿Qué productos se hacen a pedido, para reposición o ambos? ¿Quién libera, asigna y aprueba? ¿Cuáles son las etapas reales por máquina/acabado, las rutas alternativas, las reglas de retraso/rechazo/retrabajo y el momento de reservar, consumir y acreditar producto terminado? ¿Qué datos/archivos e identificadores de impresión son obligatorios? |
| **Compras e inventario** | ¿Quién compra, recibe, aprueba ajustes o mermas y transfiere? ¿Se utilizan lotes, unidades convertibles, conteos cíclicos, evidencia o recepciones parciales? ¿Caducan las reservas? ¿Qué facultades distintas necesita el rol de inventario por ubicación? |
| **Cajas, anticipos y devoluciones** | ¿Cuál es el anticipo mínimo, cuándo se permite entregar con saldo, qué medios se aceptan y cómo se concilia un faltante/sobrante? ¿Qué autorizaciones y evidencias tienen cierre, devolución, reintegro, reverso financiero y excepción de caja? ¿Se requiere control por turno, cajero o dispositivo además de sede? |
| **Web y entrega** | ¿Se vende con pago inmediato, confirmación manual o ambos? ¿Qué proveedor y notificaciones se usarán? ¿Habrá despacho, retiro, seguimiento o recogidas múltiples? ¿Qué información se comparte entre tiendas sin exponer clientes, precios o stock de otro ámbito? |
| **Personas y permisos reales** | ¿Qué hace cada puesto en un turno típico y cuáles son sus tres acciones principales? ¿Quién ve importes, datos de cliente y nómina? ¿Quién solo consulta y quién puede aprobar? ¿Cómo se cubren reemplazos, vacaciones, turnos y supervisiones de varias sedes? |
| **Entorno de uso** | ¿Escritorio, tablet o móvil? ¿Resolución y periféricos? ¿Se trabaja con guantes, por teclado o con un lector? ¿Cuántas referencias/variantes y ventas por hora/día? ¿Hay interrupciones de red, filas, transcripciones o errores observados? ¿Qué logotipos, estilos y textos debe usar cada marca? |

### Material que se puede entregar al equipo UX

| Fuente disponible | Cómo usarla |
| --- | --- |
| `CONTEXT/00…15` y [`README.md`](README.md) | Contexto histórico de requerimientos e infraestructura. `CONTEXT/` es local y está excluido de Git; este documento resume sus restricciones, no lo publica ni sustituye confirmaciones del cliente. |
| [`docs/alcance.md`](docs/alcance.md), [`docs/decisiones.md`](docs/decisiones.md), [`docs/trazabilidad.md`](docs/trazabilidad.md), [`docs/plan-avance.md`](docs/plan-avance.md) | Alcance, decisiones, dependencias, trazabilidad y evidencia por corte. |
| [`docs/pos-por-sede.md`](docs/pos-por-sede.md), [`docs/roles-y-consolas.md`](docs/roles-y-consolas.md), [`docs/plan-rutas-fabricacion.md`](docs/plan-rutas-fabricacion.md) | Contexto POS, roles y casos de uso proyectados de fabricación. |
| OpenAPI generado, `apps/api/app/modules`, `apps/api/alembic/versions`, `apps/api/tests` | API, entidades, estados y escenarios. Usar el esquema generado indicado en la sección 7, no el HTML devuelto por la URL de frontend. Los casos críticos están en `test_order_confirmation_critical.py`, `test_cash_sessions.py`, `test_identity_http_integration.py` y las suites de inventario, catálogo y clientes. |
| [`docs/pruebas-demo-docker.md`](docs/pruebas-demo-docker.md), `apps/api/scripts/seed_venta_demo.py` | Datos sintéticos para prototipos: dos empresas/sedes, pack de tarjetas, pendón, lona, dos procesos y una receta. El ejemplo de stock inicial de 100 unidades es del seed; no describe necesariamente el saldo actual de la demo tras las pruebas. |
| `apps/web/` y el ZIP del frontend | Código de la interfaz. Para contrastar un ZIP con este documento, comprobar que corresponde al mismo corte; una exportación anterior puede tener rótulos o pantallas distintas. |

El documento puede compartirse sin credenciales ni datos personales de clientes. No incluye archivos de entorno, tokens, volcados de base ni expedientes de clientes; tampoco afirma que existan documentos adicionales del cliente fuera del contexto disponible.
