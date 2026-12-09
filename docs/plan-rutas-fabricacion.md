# Rutas de fabricación reutilizables por variante

## Objetivo y alcance

Crear procesos de taller una sola vez y reutilizarlos en distintos productos.
Desde **Catálogo → Producto → Fabricación**, el responsable define una **ruta
base**. Cada SKU puede heredarla o guardar una **ruta propia**, con controles
para incluir u omitir procesos completos y etapas individuales. Omitir conserva
la posición, la versión y los ajustes para poder reactivar el proceso.

Este corte configura la fabricación. No libera órdenes, interpreta
transiciones, asigna máquinas automáticamente, reserva ni consume inventario.

## 1. Funciones de fabricación y sus complementos

### F1. Plantillas workflow · biblioteca de procesos

**Qué hace:** conserva cómo se realiza una actividad repetible, como **Revisión
de arte**, **Impresión digital** o **Laminado en frío**, sin necesitar una copia
para cada producto.

| Subfunción | Descripción y alcance | Complemento |
| --- | --- | --- |
| **F1.1 Crear y consultar plantilla** | Registra un nombre y una descripción opcional; conserva el usuario propietario. Crear la plantilla no le añade etapas ni la vincula a un producto. | **F1.2** define el trabajo; **F2.2** reutiliza la plantilla. |
| **F1.2 Definir etapas** | Cada etapa tiene una clave interna única dentro de la versión, un nombre visible y una descripción opcional. Ejemplo: `revisar_medidas` identifica **Revisar medidas** aunque el cliente solo necesite el nombre. | **F1.3** vincula etapas; **F2.4** ajusta si aplican a una ruta. |
| **F1.3 Definir transiciones** | Se eligen las etapas de origen y destino dentro de la misma versión. Se puede guardar una regla avanzada opcional. Se rechazan transiciones repetidas o que refieran a etapas inexistentes. La consola lee las conexiones por nombre; el sistema no interpreta las reglas en este corte. | **F1.2** aporta las etapas; la futura ejecución deberá interpretar las conexiones. |
| **F1.4 Establecer el valor por defecto** | Cada etapa nace **activa** u **omitida**. Si una versión anterior no trae esta opción, la etapa se interpreta activa. Ejemplo: **Prueba de color** puede quedar omitida de partida. | **F2.4** puede incluirla para un SKU sin cambiar el valor de la plantilla compartida. |
| **F1.5 Versionar y consultar** | Cada guardado crea una definición numerada e inmutable. La consulta muestra las etapas y sus estados por defecto, más sus transiciones. El JSON sigue disponible como detalle técnico. | **F2.2** fija la versión precisa; publicar `Impresión v2` no actualiza por sí solo los productos que usan `v1`. |

### F2. Ruta de fabricación · ficha de producto

**Qué hace:** compone una ruta ordenada a partir de versiones de procesos
existentes. Permite que un mismo producto tenga configuraciones distintas por
SKU sin duplicar la biblioteca.

| Subfunción | Descripción y alcance | Complemento |
| --- | --- | --- |
| **F2.1 Elegir el alcance** | En **Editar ruta para** se elige la **Ruta base del producto** o una variante por SKU y nombre. El alcance seleccionado determina qué ruta se consulta, edita y guarda. | Catálogo identifica la variante; **F2.7** determina si tiene ruta propia. |
| **F2.2 Reutilizar y ordenar** | Se añade una plantilla existente fijando su versión. La más reciente se propone al agregar, pero se puede elegir otra. **Subir/Bajar** modifica la secuencia; cada plantilla puede aparecer una vez por revisión de la ruta. | **F1.5** ofrece versiones reutilizables sin alterar rutas guardadas. |
| **F2.3 Activar u omitir un proceso** | Un proceso añadido parte activo. Apagar **Laminado** lo excluye de la vista previa y conserva versión, posición y ajustes. Volver a encenderlo restaura esos datos. **Quitar** retira el proceso de la siguiente revisión. | **F2.5** muestra lo que quedó incluido; **F2.6** conserva las revisiones anteriores. |
| **F2.4 Ajustar una etapa** | Dentro del proceso se puede incluir u omitir una etapa concreta y ver si está siguiendo el valor de la plantilla o un ajuste manual. Si se apaga el proceso, todas sus etapas quedan fuera de la ruta efectiva. Los ajustes se conservan para una reactivación. | **F1.4** aporta el valor inicial. La API valida que la etapa pertenezca a la versión elegida. |
| **F2.5 Previsualizar la ruta** | La vista previa enumera solo los procesos incluidos, en su orden. El editor conserva los omitidos y explica su estado. La vista previa representa configuración, no trabajo programado. | **F2.3** controla si entra el proceso; **F2.4** controla sus etapas. |
| **F2.6 Guardar y consultar historial** | Se crea una revisión del alcance seleccionado. Su historial conserva el orden, las versiones fijadas y el estado de los procesos y etapas. Consultar una revisión anterior no la vuelve vigente. | **F1.5** mantiene reproducible el contenido consultado. |
| **F2.7 Heredar o personalizar** | Mientras no tenga ruta propia, un SKU usa la ruta base vigente. El primer guardado en el SKU crea su ruta propia v1; futuros cambios de base alcanzan a los SKU que siguen heredando. La personalización de un SKU no cambia su producto base ni sus hermanos. | **F2.1** hace explícito el alcance. La vuelta de una ruta propia a herencia automática no forma parte de este corte. |

### F3. Recetas BOM · materiales por SKU

**Qué hace:** define qué componentes y cantidades se requieren para fabricar
una variante. La ruta explica **cómo se fabrica**; la BOM explica **qué se usa**.

| Subfunción | Descripción y alcance | Complemento |
| --- | --- | --- |
| **F3.1 Elegir variante fabricada** | Una receta pertenece a un SKU del catálogo, no al nombre genérico del producto. Dos SKU pueden compartir ruta y usar distinta película o cantidad de papel. | **F2.1** usa la misma selección en la ficha y muestra la receta correspondiente. |
| **F3.2 Definir componentes** | Cada componente referencia una variante de insumo, cantidad y unidad por unidad fabricada. Ejemplo: `DEMO-PEN-001` requiere `1,1 m` de `DEMO-LONA-MP`. | Catálogo identifica el insumo; Inventario informa su disponibilidad por ubicación. |
| **F3.3 Sellar y consultar versiones** | La versión sellada conserva su definición. La ficha muestra la última receta de ese SKU o indica que no hay receta; en **Recetas BOM** se consulta la composición y las versiones. | **F2.6** conserva el historial de ruta de forma separada al historial de materiales. |
| **F3.4 Simular cantidades** | Elegir una versión e ingresar las unidades a fabricar calcula requerimientos teóricos. Dos pendones requieren `2,2 m`. La simulación no verifica disponibilidad por sí sola, registra merma, reserva ni consume materiales. | Inventario permite comparar los requerimientos con el saldo real por titular–ubicación. |

### Ejemplo: tarjetas que reutilizan procesos

| SKU de ejemplo | Revisión de arte | Impresión | Acabado | Empaque |
| --- | --- | --- | --- | --- |
| `TAR-01 · 0×1 estándar` | Activa | Plantilla elegida por el taller | Omitido | Activo |
| `TAR-44 · 4×4 sin acabado` | Activa | Digital activa | Laminado omitido manualmente | Activo |
| `TAR-44-HOLO · 4×4 holográfica` | Activa | Digital activa | Laminado holográfico activo | Activo |
| `TAR-22-TEX · 2×2 con textura` | Activa | Plantilla de la máquina correspondiente | Texturizado activo | Activo |

Las combinaciones `0×2`, `2×2`, `4×4`, `3×3`, `3×0` y `3×1` pueden
representarse como variantes cuando son opciones vendibles. Si cambia una
etapa, ajústala localmente; si cambia la máquina y con ella las instrucciones,
elige la plantilla de ese proceso; si cambian los insumos, ajusta la BOM.
La combinación de tintas no deduce automáticamente la máquina, el acabado ni
la receta. Los ejemplos ilustran el uso del sistema, no reglas de taller.

## 2. Funciones disponibles en el resto de la consola y el POS

| Función | Subfunciones disponibles y su alcance | Relación con fabricación |
| --- | --- | --- |
| **F4. Catálogo comercial** | **Buscar/consultar** productos; **crear/editar** datos; **crear/editar variantes** con SKU; **categorías y atributos**; **imágenes privadas**; **precios con vigencia** y **publicación** por empresa/canal; **desactivar** recursos conservando historial. | Producto y SKU dan identidad a rutas y BOM. Configurar fabricación no publica el SKU, fija su precio ni crea stock. |
| **F5. Clientes** | **Crear**, **buscar**, **editar** el nombre y **dar de baja**. Un cliente activo se puede vincular a un borrador. No se asigna por defecto a una empresa. | Identifica al comprador; no decide pasos, máquina ni materiales. |
| **F6. Pedidos · borrador** | **Crear** por empresa y canal con cliente opcional; **agregar** artículos, **editar** cantidades, **quitar** líneas conservando al menos una y **listar/filtrar** por empresa y fecha. Las variantes deben estar publicadas para la combinación seleccionada. | Es una referencia comercial. Crear o editar un borrador de consola no reserva stock, genera una orden de fabricación ni aparece como venta en la caja de una sede. |
| **F7. Inventario compartido** | **Consultar** saldos físico, reservado y disponible por titular–ubicación–variante; **Kardex**; **registrar** recepción, salida o ajuste; **reservar** manualmente y **liberar** la reserva completa. | Permite contrastar materiales disponibles con la BOM. Las rutas y la simulación no generan movimientos. |
| **F8. Caja administrativa** | **Elegir empresa**, **declarar apertura**, **consultar historial/detalle**, **declarar cierre**. Es independiente de la caja POS por sede. | La configuración de fabricación no usa la caja. |
| **F9. POS por sede** | **Ingresar por sede**, **abrir/cerrar caja**, **consultar catálogo y stock**, **crear/editar borradores**. En la demo habilitada: **cotizar y confirmar venta de stock**, **reservar**, **abonar en efectivo**, **entregar con saldo cero** y **conciliar** el cierre. | La venta de stock ya probada consume su reserva al entregar. No ejecuta rutas de taller ni cubre pedidos mixtos, pasarela o factura electrónica. |
| **F10. Administración y acceso** | **Consultar/registrar entidades y ubicaciones**, **ver auditoría**, **crear roles y cuentas**, **conceder permisos delegables**, **administrar sedes y asignaciones POS**. | Controla quién configura. La sede identifica titular y ubicación del stock; no hace que la ruta sea ejecutable. |

## 3. Roles y configuración

### Acceso efectivo hoy

1. **Propietario global (`owner`).** Rol de negocio con acceso a administrar
   catálogo, plantillas, rutas y BOM. El propietario inicial se provisiona
   fuera del alta normal; existe un único propietario global.
2. **Propietario técnico (`owner_dev`).** Identidad técnica opcional
   provisionada fuera de la consola. No obtiene acceso de negocio por el solo
   nombre del rol.
3. **Rol administrativo delegado.** En **Administración → Usuarios y roles**,
   primero se crea el rol y se seleccionan sus permisos; después se crea la
   cuenta, con rol obligatorio. Hoy se puede delegar **consulta de usuarios**,
   **consulta de roles** y **consulta de caja**. El alta de consola asigna
   alcance global; la API también admite asignaciones por empresa. Las
   operaciones de alta guardan su asociación de forma atómica.
4. **Perfil POS (`cajero` o `supervisor`).** Se asigna en **Administración →
   Sedes POS** por usuario y sede. Una misma cuenta puede tener un perfil
   diferente en cada sede. El perfil no abre la consola ni concede
   autorización para fabricar.

El catálogo enumera `catalog`, `customers`, `orders`, `inventory`, `cash`,
`bom`, `workflows`, `configuration`, `pos`, `users` y `roles`. Estar enumerado
no equivale a poder delegarse: la API marca las acciones asignables y hoy las
rutas de catálogo, workflows y BOM exigen propietario global. Allí donde se
evalúan los permisos generales, se considera el alcance y una denegación
explícita del usuario prevalece. Como catálogo y BOM son compartidos, el
alcance futuro de fabricación debe acordarse por producto, línea o taller:
un alcance de caja por empresa no se traslada automáticamente.

### Casos de uso para roles proyectados

Los nombres siguientes son una propuesta operativa. Cada acceso nuevo
requiere autorización en la API, alcance explícito en los datos y pruebas
tanto de concesión como de denegación.

| Rol | Casos de uso por configurar | Alcance y límites | Estado |
| --- | --- | --- | --- |
| **Propietario de negocio** | CU-00: administrar usuarios y aprobar políticas de taller; revisar quién configuró rutas y resolver excepciones. | Global; conserva control sobre permisos reservados y decisiones compartidas. | Administración global disponible; aprobación formal pendiente. |
| **Ingeniería de procesos** | CU-01: crear/versionar plantillas, definir etapas y transiciones, establecer valores por defecto y revisar versiones usadas. | Biblioteca autorizada. Sin cuentas, caja ni publicación comercial. | Configuración disponible para propietario; delegación pendiente. |
| **Planificación de catálogo** | CU-02: componer y versionar ruta base. CU-03: activar/omitir procesos y etapas para un SKU y verificar historial. | Productos o líneas asignados. Puede reutilizar la biblioteca sin editar la plantilla compartida. | Configuración disponible para propietario; delegación por ámbito pendiente. |
| **Responsable de materiales** | CU-04: definir y sellar BOM, simular requerimientos y contrastar disponibilidad. | SKU y ubicaciones asignados. Consultar stock, ajustar stock y autorizar consumo son facultades distintas. Sin caja ni edición de plantillas. | BOM disponible para propietario; delegación pendiente. |
| **Jefatura de producción** | CU-05: revisar ruta y BOM de una orden, aprobar excepción, asignar operario/máquina y replanificar con motivo. | Órdenes de su taller o sede; debe respetar la revisión fijada al liberar la orden. | Proyectado: requiere órdenes, asignación y aprobación. |
| **Operario de taller** | CU-06: leer instrucciones, iniciar/terminar una etapa asignada y reportar bloqueo, evidencia o merma. | Solo órdenes y etapas asignadas; sin editar ruta base, BOM, precios ni permisos. | Proyectado: falta ejecución y registro de avance. |
| **Control de calidad** | CU-07: consultar especificaciones, aprobar/rechazar con observación y solicitar retrabajo. | Inspecciones del ámbito autorizado. Sin editar plantillas ni cobrar. | Proyectado: faltan estados de inspección y retrabajo. |
| **Ventas o caja de sede** | CU-08: consultar qué variante se vende y, a futuro, informar su avance de producción; operar caja según su sede. | Consulta de estado sin editar rutas o recetas. Mantiene las asignaciones POS de sede y la sesión de caja correspondiente. | POS de stock ya disponible en demo; avance de fabricación pendiente. |

Pruebas clave al habilitar permisos: quien edita la ruta de un SKU no obtiene
escritura sobre la plantilla compartida ni acceso a productos ajenos; el
operario solo ve su trabajo asignado; un rol técnico no gana acceso de negocio
implícitamente.

## 4. Árbol conceptual del primer requerimiento

```mermaid
flowchart TD
    Root["Rutas de fabricación reutilizables"]
    Root --> Library["Biblioteca de plantillas"]
    Library --> Version["Versión fija del proceso"]
    Version --> Steps["Etapas con activación por defecto"]
    Version --> Transitions["Transiciones de la plantilla"]
    Root --> Product["Ficha de producto · Fabricación"]
    Product --> Base["Ruta base versionada"]
    Product --> SKU["Variante · SKU / tintas / acabado"]
    SKU --> Scope{"¿Tiene ruta propia?"}
    Scope -- "No: hereda" --> Base
    Scope -- "Sí: usa su revisión" --> Own["Ruta propia versionada"]
    Base --> Composition["Procesos ordenados de la ruta"]
    Own --> Composition
    Composition --> Ref["Referencia a versión de la plantilla"]
    Ref -. "reutiliza" .-> Version
    Composition --> ProcessSwitch["Proceso activo u omitido"]
    ProcessSwitch --> StepSwitch["Etapas por defecto o ajustadas manualmente"]
    StepSwitch --> Preview["Vista previa del orden activo"]
    Preview --> Save["Guardar revisión e historial del alcance"]
    SKU --> BOM["BOM por variante · materiales y cantidades"]
    BOM --> Simulate["Simulación teórica de requerimientos"]
    Save -. "futura configuración de orden" .-> Future["Liberar y ejecutar en taller · proyectado"]
    Simulate -. "referencia de materiales" .-> Future
```

## 5. Plan de implementación y aceptación

1. **Persistencia y API:** evolucionar el formato de guardado sin romper
   llamadas anteriores. Conservar procesos históricos como activos, validar
   que el SKU pertenece al producto y que los ajustes referencian etapas
   existentes. Verificar herencia y revisiones independientes en PostgreSQL.
2. **Plantillas:** seleccionar etapas por nombre y su valor por defecto;
   consultar una versión como lista de etapas y conexiones. Verificar que
   las versiones anteriores sin valor por defecto se siguen leyendo.
3. **Ficha de fabricación:** abrir **Pendón fabricable · Demo**, seleccionar
   la base y luego `DEMO-PEN-001`. En la primera consulta, si aún no hay ruta
   propia, comprobar que hereda y muestra su BOM. En una copia de pruebas,
   omitir un proceso o una etapa, guardar y volver a consultar. La base debe
   conservarse y el SKU debe recordar su elección. Hacer un segundo guardado,
   consultar la versión anterior y comprobar que dos pendones siguen
   simulando `2,2 m` sin mover inventario.

### Contratos que respaldan la prueba

| Operación en código | Entrada y resultado |
| --- | --- |
| `create_template`, `list_templates`, `get_template` | En `/api/v1/workflow-templates` se crea y consulta la identidad del proceso. Aún no constituye una versión reutilizable. |
| `create_version`, `list_versions`, `get_version` | En `/api/v1/workflow-templates/{template_id}/versions` se guardan y leen etapas y transiciones. El campo `enabled_by_default` es opcional para quien usa el contrato anterior; si falta, vale `true`. |
| `read_pipeline` | `GET /api/v1/catalog/products/{product_id}/production-pipeline`. Sin `variant_id` lee la base. Con `variant_id` lee la configuración del SKU o informa `inherited: true` si está usando la base. Con `version` consulta una revisión explícita del alcance indicado. |
| `create_pipeline` | `POST` a la misma ruta: recibe los procesos en orden con `workflow_version_id`, `enabled` y `step_overrides` por clave de etapa. Devuelve la revisión guardada y los estados efectivos. La carga antigua con `workflow_version_ids` sigue funcionando para configuraciones sin ajustes. |
| `require_global_owner` | Evalúa la identidad y la asignación de propietario global del negocio antes de entregar o cambiar plantillas, rutas o BOM. Restringir un botón en la interfaz no sustituye este control. |

**Referencias**: [roles y consolas](roles-y-consolas.md),
[guía Docker](pruebas-demo-docker.md),
[autorización y roles](../apps/api/app/modules/identity/router.py),
[catálogo de permisos](../apps/api/alembic/versions/0028_permission_catalog.py),
[contrato de rutas](../apps/api/app/modules/workflows/product_pipeline.py) y
[BOM](../apps/api/app/modules/bom/router.py).
