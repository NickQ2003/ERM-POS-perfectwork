# Guía de la demo

**PerfectWork · Supercupos** | Manual de uso para clientes

Prueba una venta de tarjetas, calcula la lona para tres pendones y sigue dos cupos de impresión desde la plancha hasta el ingreso en inventario.

## Cómo entrar

1. Abre el enlace de la demo que te compartieron. La dirección terminada en **/app** reúne todos los perfiles. **/login** muestra la administración y **/pos** el punto de venta.
2. Elige **Propietario global** y pulsa **Ingresar a la demo**. La tarjeta completa la cuenta y el espacio de trabajo. No necesitas contraseña.
3. En **Inicio**, elige una tarea. En un teléfono, abre el menú con el botón de tres líneas. Para probar otra función, pulsa **Cambiar perfil**.

![Accesos directos del propietario en Inicio](inicio.png)

## ¿Qué quieres hacer?

| Tarea | Dónde empezar | Página |
|---|---|---|
| Entender empresas, sedes y perfiles | Inicio | 2 |
| Crear un producto y ponerle precio | Catálogo | 3 |
| Registrar mercancía o revisar movimientos | Inventario | 4 |
| Configurar cómo se fabrica un producto | Fabricación | 5 |
| Calcular materiales y revisar versiones | Fabricación → Materiales | 6 |
| Vender, cobrar, entregar y cerrar caja | Punto de venta | 7 |
| Crear roles y comprobar los accesos | Usuarios y roles | 8 |
| Resolver dudas y conocer los límites | Preguntas frecuentes | 9 |
| Planificar cupos y revisar la plancha | Producción | 10 |
| Validar etapas y resolver casos | Producción → Abrir | 11 |
| Ajustar tamaños y máquinas por etapa | Configuración del taller | 12 |
| Pasar ventas a la cola automáticamente | Producción → Colas por producto | 13 |

> **Antes de empezar:** usa datos ficticios. Los cambios se guardan en este navegador y dirección web. Para seguir los ejemplos, cambia de perfil en la misma pestaña. Los importes están en pesos colombianos (COP).

---

# Quién hace qué

**PerfectWork** vende al por menor y **Supercupos** al por mayor. Comparten el catálogo. Cada empresa decide qué ofrece y a qué precio en la web y en el punto de venta (POS).

## Elige el perfil según la tarea

| Perfil de ejemplo | Qué puedes hacer |
|---|---|
| Propietario global | Configurar productos, inventario, fabricación, empresas, cuentas y permisos. Consultar la auditoría. |
| Andrea · Cajero POS | Operar la caja, vender, recibir abonos y entregar pedidos de la sede PerfectWork. |
| Mateo · Supervisor POS | En PerfectWork, revisar primero el turno y operar las mismas funciones que el cajero. También tiene un perfil de cajero en Supercupos. |
| Laura · Lectura de caja PW | Consultar la caja administrativa de PerfectWork sin abrirla ni cerrarla. |
| Camila · Lectura de identidad | Consultar cuentas y roles sin modificarlos. |
| Planificación de producción | Programar planchas, ajustar cupos e iniciar trabajos manuales. |
| Operario de producción | Iniciar planchas llenas, validar etapas, resolver casos y recibir el producto terminado. |

## Cómo se relacionan las empresas y el inventario

En **Empresas y sedes**, el propietario puede crear cuatro tipos de registro:

1. **Empresa:** quién vende y define los precios.
2. **Titular:** a quién pertenecen las existencias.
3. **Ubicación:** dónde se guardan, por ejemplo, Almacén central.
4. **Sede POS:** dónde se vende. Al crearla, elige la empresa, el titular y la ubicación que abastecen esa sede.

Las dos sedes iniciales usan el mismo titular y almacén central. Si PerfectWork entrega dos paquetes, Supercupos también verá dos menos allí. Cada sede conserva sus propios pedidos y su propia caja. El almacén auxiliar tiene un saldo independiente.

## Ayuda dentro de la aplicación

- **Guía rápida** explica la pantalla. Usa **Anterior**, **Siguiente** y **Ver aquí** para encontrar el control. En un formulario, pulsa **Guía**.
- Pasa el ratón por el botón **ⓘ**, enfócalo con el teclado o tócalo para consultar una definición. Pulsa **Escape** para cerrar la ayuda.
- Usa **Ver todo** para comparar secciones. La flecha de una sección la minimiza. **Ocultar descripciones** simplifica la vista.
- Las listas largas muestran seis registros por página. La búsqueda incluye las demás páginas. En el móvil, las filas aparecen como tarjetas.

> **Cambiar empresa** filtra la información comercial. **Cambiar perfil** modifica los módulos y acciones disponibles. Son decisiones distintas.

---

# Productos, variantes y precios

En **Catálogo**, busca «tarjetas» y abre la ficha de **Tarjetas de presentación**. La cabecera contiene los datos comunes. Debajo eliges la presentación que quieres consultar.

![Selector de variante y código SKU](variante.png)

**Producto** es la familia. **Variante** es una presentación, como Mate · 100 unidades. **SKU** es el código único de esa presentación. Por ejemplo, `DEMO-TAR-001` identifica el paquete mate y `DEMO-TAR-002` el brillante. Cambia de variante y observa las tarjetas de oferta, existencias y fabricación.

## Cómo crear un producto

1. En **Catálogo → Nuevo producto**, escribe el nombre, el tipo y la descripción. Elige **Vendible** para un artículo que se venderá desde existencias.
2. Escribe el nombre y SKU de la primera variante en ese formulario. Usa **+ Variante** para las siguientes. **Imagen de variante** carga un JPEG o PNG propio; **Usar general** recupera la primera imagen del producto.
3. En **Oferta comercial**, elige la fila de empresa y canal. Pulsa **Precios**, registra el importe y, si corresponde, las fechas de vigencia. Pulsa **Publicar** en esa fila.
4. Registra las unidades disponibles en **Inventario** (pág. 4). Publicar no añade mercancía.

![Oferta de las tarjetas mate en las dos empresas y canales](oferta.png)

En **Definiciones** se gestionan categorías y atributos. Los atributos no crean variantes automáticamente. En **Editar producto** puedes cambiar datos y categorías. **Imágenes** permite añadir archivos locales JPEG o PNG de hasta 5 MiB.

> **Para cotizar:** la variante debe estar activa y publicada en el POS de esa empresa, con un único precio vigente mayor que cero. Si tiene receta, activa la venta por cupos (pág. 13).

---

# Inventario y movimientos

En **Inventario**, selecciona titular, ubicación y SKU. Para revisar las tarjetas mate del ejemplo, elige **Titular de ejemplo → Almacén central → DEMO-TAR-001**.

![Saldos iniciales del almacén central](saldos.png)

| Concepto | Cómo interpretarlo |
|---|---|
| Físico | Unidades que están en el almacén, incluidas las apartadas. |
| Reservado | Unidades apartadas para un pedido o una reserva manual. |
| Disponible | Lo que todavía puedes ofrecer: físico menos reservado. |
| Kardex | Historial de entradas y salidas, con fecha, motivo y saldo físico resultante. |

## Registrar una entrada o salida

1. Verifica el almacén y el producto. En **Operaciones**, pulsa **Registrar movimiento**.
2. Elige **Recepción** para sumar mercancía, **Salida** para retirarla o **Ajuste con signo** para corregir el conteo. Un ajuste de −2 resta dos unidades.
3. Indica cantidad y motivo. Guarda y abre **Kardex** para comprobar el cambio. También puedes llegar desde **Catálogo → Existencias → Ver Kardex** en la fila del almacén que te interesa.

## Qué ocurre al vender dos paquetes

| Momento | Físico | Reservado | Disponible |
|---|---:|---:|---:|
| Antes de vender | 100 | 0 | 100 |
| Al confirmar el pedido | 100 | 2 | 98 |
| Después de cobrarlo por completo | 100 | 2 | 98 |
| Al registrar la entrega | 98 | 0 | 98 |

En **Crear reserva manual**, indica una cantidad y una referencia única. Para deshacerla, abre **Reservas → Liberar**. Recuperas disponibilidad sin cambiar el físico. Las reservas de un pedido se consumen al entregar y no se liberan desde esta lista.

> **Para repetir la venta de la página 7 con estos números**, no registres movimientos de prueba en las tarjetas mate. Usa otra variante. El almacén auxiliar empieza con 20 paquetes y se cuenta por separado.

---

# Fabricación: diseñar una ruta

Una **ruta** explica cómo se fabrica el artículo. Una **receta** indica qué materiales requiere. Puedes configurar solo una de las dos o ambas.

![Secciones de Fabricación](fabricacion.png)

## 1. Elige a quién afecta el cambio

En **Fabricación → Producto**, busca «pendón». Selecciona **Ruta base** para configurar el proceso común o `DEMO-PEN-001` para trabajar en esa presentación. Comprueba la selección sobre las tarjetas antes de editar.

- **Ruta base:** se aplica a las variantes que no tienen ruta propia.
- **Ruta propia:** al guardarla para un SKU, esa presentación deja de seguir los cambios de la base.

## 2. Crea o reutiliza un proceso

En **Procesos**, busca una plantilla existente o pulsa **+ Plantilla**, escribe un nombre y abre **+ Nueva versión visual**. Una plantilla es un proceso reutilizable, por ejemplo, «Preparación».

Escribe las etapas en orden. Si la segunda tiene seis alternativas, indica **6** en **Cantidad de variantes**. El editor genera `2.01` a `2.06` y conecta las etapas. Puedes dar a cada alternativa un nombre y guardar la versión.

![Procesos ordenados en el editor visual](procesos.png)

## 3. Ajusta la ruta en el editor visual

1. Pulsa **Agregar a esta ruta** desde la biblioteca o **Editar ruta en canvas → Agregar proceso**. Selecciona una tarjeta para ver sus etapas.
2. Arrastra las tarjetas o usa **Antes** y **Después** para cambiar el orden.
3. Para usar solo la opción `2.03`, pulsa **Ninguna** en esa etapa y activa `2.03`. Si omites un grupo completo, las etapas activas se reconectan.
4. Comprueba las flechas y pulsa **Guardar revisión**. **Cancelar** descarta el borrador.

![Interruptores de las etapas de un proceso](etapas.png)

> **Dos significados de variante:** en el catálogo identifica una presentación con SKU. En el editor es una alternativa de trabajo; no crea un producto nuevo.

---

# Materiales y versiones

La **receta BOM** es la lista de insumos que requiere una unidad. Un **insumo** es un material que se usa para fabricar, por ejemplo, la lona de un pendón.

## Prueba: ¿cuánta lona necesitan tres pendones?

1. En **Fabricación → Producto**, elige **Pendón publicitario** y selecciona `DEMO-PEN-001`.
2. Abre **Materiales** y comprueba el código que aparece junto a **Receta BOM**.
3. Escribe **3** en **Cantidad a fabricar**. Con la receta inicial, cada pendón requiere 1,1 metros de lona. El resultado esperado es **3 × 1,1 = 3,3 metros**.

![Cálculo de materiales para tres pendones](receta.png)

## Cómo cambiar la receta

Pulsa **+ Versión BOM**. Busca cada insumo por nombre o SKU, indica la cantidad por unidad y escribe la unidad de medida. Usa **+ Componente** para añadir otro material. Comprueba las cantidades y pulsa **Sellar versión**.

## ¿Qué cambia al guardar?

| Acción | Resultado |
|---|---|
| Guardar una versión de plantilla | Crea una nueva definición del proceso. Las rutas existentes conservan la versión que usaban. |
| Revisar actualización | Muestra la nueva versión en una vista previa. Revisa los interruptores y guarda la revisión para aplicarla. |
| Guardar revisión de ruta | Conserva el orden y las etapas elegidas. Puedes consultar revisiones anteriores en el historial. |
| Eliminar de la biblioteca | Retira la plantilla para usos nuevos. Las rutas que ya la utilizaban conservan su versión. |
| Sellar una receta | Guarda una lista de materiales por unidad. Cambiar la cantidad a fabricar solo recalcula el resultado. |

> **Calcular no descuenta.** Para fabricar, abre **Producción → Nueva producción**. El sistema revisa el disponible y descuenta los insumos al iniciar el lote.

---

# Una venta de principio a fin

Usa **Cambiar perfil → Andrea · Cajero POS → Sede PerfectWork**. Este ejemplo supone que la caja está cerrada, los precios son los iniciales y no hay otros cobros en el turno.

## 1. Abre caja y prepara la venta

En **Caja POS → Abrir caja**, declara **$50.000** de fondo inicial. En **Nueva venta**, busca `DEMO-TAR-001`, agrega dos paquetes y pulsa **Cotizar**. Cada paquete de 100 tarjetas cuesta $12.500. El total debe ser **$25.000**.

![Cotización de dos paquetes en el punto de venta](venta.png)

## 2. Confirma, cobra y entrega

1. Revisa cantidades y total. **Editar pedido** permite corregir la cotización. **Confirmar y reservar** comprueba precios y disponibilidad, fija el total y aparta dos paquetes.
2. En **Pedidos de sede → Confirmados**, abre el pedido. Registra un abono de **$10.000**. El saldo pendiente queda en **$15.000**.
3. Abre de nuevo el pedido y registra los **$15.000** restantes. Con saldo cero, pulsa **Registrar entrega**. El físico del almacén central pasa de 100 a 98.

## 3. Cierra el turno

En **Caja POS → Declarar cierre**, compara el efectivo contado con el esperado: **$50.000 de fondo + $25.000 cobrados = $75.000**. Si declaras $75.000, la diferencia es cero. Comprueba el resultado en **Historial de la sede**.

> **Prueba la relación entre empresas.** Cambia al cajero de Supercupos. El mismo paquete cuesta $10.000 y quedan 98 disponibles en el almacén central compartido. El pedido de PerfectWork pertenece a su sede y no aparece en Supercupos.

---

# Roles y permisos

Un **rol** reúne consultas o acciones de producción. Una **asignación POS** autoriza a operar en una sede. Se configuran por separado.

## Prueba: crear un rol de operaciones

1. Como propietario, abre **Usuarios y roles → Roles → Crear rol**. Escribe «Consulta de operaciones».
2. Pulsa **Operaciones**. El ejemplo selecciona Catálogo, Inventario y Fabricación. Puedes ajustar cada tarjeta o buscar un permiso. Elegir otro ejemplo reemplaza la selección.
3. Revisa la **Vista previa**. En móvil, pulsa **Resumen**. Guarda con **Crear rol**.
4. En la fila del rol, pulsa **Asignar**, busca una cuenta de prueba y revisa qué rol reemplazarás. Si prefieres una cuenta nueva, entra en **Usuarios → + Cuenta** y elige el rol allí.
5. Pulsa **Cambiar perfil**, entra con esa cuenta y comprueba qué módulos aparecen.

![Vista previa del rol de operaciones](permisos.png)

## Las diez consultas disponibles

| Alcance | Permisos | Qué significa |
|---|---|---|
| Por empresa | Pedidos administrativos y Caja administrativa | Elige una o varias empresas para cada permiso, o todas las actuales y futuras. |
| Global | Catálogo, Clientes, Inventario y Fabricación | Permiten consultar los datos compartidos del módulo elegido. Catálogo no incluye precios. |
| Global | Empresas y sedes, Usuarios, Roles y Auditoría | Cada permiso se elige por separado. Consultar usuarios no concede la consulta de roles. |

**Editar** cambia el acceso de todas las cuentas con ese rol. **Duplicar** crea una copia independiente. En **Taller · escritura** puedes autorizar **Planificar producción** o **Validar producción** por separado. Ambos permisos son globales y permiten movimientos de inventario asociados al lote.

## Para que una persona pueda vender

En **Asignaciones POS → Asignar sede**, elige cuenta, sede y perfil de cajero o supervisor. **Revocar** retira el acceso a esa sede. El rol de consola se conserva. Dar de baja una cuenta impide ingresar y retira sus asignaciones POS.

---

# Otras tareas y dudas frecuentes

## Clientes, pedidos y control de caja

**Clientes.** Busca por nombre antes de crear un registro. El directorio es común a las empresas. Dar de baja un cliente lo excluye de las selecciones nuevas y conserva el vínculo con sus pedidos anteriores.

**Pedidos administrativos.** En **+ Nuevo borrador**, elige empresa, canal, cliente opcional y los artículos con sus cantidades. Puedes guardar varias líneas y editarlas después. El borrador no fija precios, reserva unidades ni cobra. Aunque elijas el canal POS, no se convierte en un pedido de sede.

**Caja administrativa.** El propietario declara aperturas y cierres por empresa y revisa su historial. Los abonos de ventas se registran en **Caja POS** de la sede. Para comprobar el dinero de un turno, revisa esa caja.

**Auditoría.** Muestra los cambios locales más recientes primero. Busca una acción, como «Pedido entregado», y comprueba fecha, responsable y sede. Para ver cuántas unidades entraron o salieron, consulta el **Kardex**.

## Si algo no sale como esperabas

| Situación | Qué revisar |
|---|---|
| No veo un módulo o un botón. | Comprueba el perfil, los permisos de consulta y la sede. Despliega la sección si está minimizada. |
| No puedo cotizar. | Revisa SKU activo, publicación, canal POS y un único precio positivo vigente. Prueba las tarjetas mate, no el pendón con receta. |
| No puedo confirmar o cobrar. | Abre la caja de la sede. Para confirmar, verifica también las unidades disponibles. El abono no debe superar el saldo. |
| No puedo entregar. | Abre el pedido confirmado y comprueba que el saldo pendiente sea cero. |
| La ruta sigue igual tras editar la plantilla. | Pulsa **Revisar actualización** y guarda la revisión. Comprueba si el SKU usa ruta propia. |
| Otra persona no ve mis cambios. | La demo no sincroniza navegadores, dispositivos ni pestañas. Compartan pantalla para revisar una misma prueba. |

## Alcance de esta versión

La demo simula el taller en este navegador, sin conexión a máquinas. No procesa dinero real ni autentica usuarios en un servidor. Tampoco incluye tienda web operativa, facturación DIAN, compras, nómina, devoluciones ni transferencias automáticas entre almacenes.

> **Para volver al inicio:** entra como propietario y pulsa **Reiniciar demo** solo si quieres borrar los cambios locales y recuperar los ejemplos originales. Para salir sin borrar datos, usa **Salir del perfil**.

---

# Cupos y planchas

Un **cupo** representa un diseño. Un **lote** agrupa diseños compatibles del mismo producto. En esta prueba manual, cada cupo es un millar de tarjetas de 90 × 54 mm. Para recibir las ventas automáticamente, consulta la página 13.

## Preparar la variante

Como propietario, busca `SC-MILLAR` en **Configuración del taller**. Revisa el tamaño y la máquina asignada (pág. 12). Pulsa **Editar plancha** para elegir el papel y el pliego. La vista compara dos orientaciones si permites el giro. Estos valores son ejemplos: ajústalos al papel y a la máquina del taller.

Elige una materia prima almacenada por pliegos. Usa la **receta BOM** solo para los demás materiales por unidad. Comprueba que la variante tenga una ruta activa.

## Prueba: dos diseños de Supercupos

1. Elige **Planificación de producción → Producción → Nueva producción**. Selecciona `SC-MILLAR`, Supercupos, almacén central y una unidad por cupo.
2. Escribe `PED-21-A` y `PED-21-B`, uno por línea. Son referencias manuales únicas por empresa. En otra prueba usa códigos nuevos.
3. Comprueba la vista previa. Los números identifican los diseños y el guion indica una posición libre.

![Dos diseños sobre el mismo pliego](plancha.png)

En el pliego de ejemplo caben 25 posiciones. Con 12 por diseño hacen falta **84 pliegos** para alcanzar 1.000 copias por diseño. El 3 % adicional se redondea a 3 pliegos. El área no entregada incluye recortes, excedentes y merma.

4. Pulsa **Iniciar y descontar**. Se descuentan **87 pliegos** de `SC-PAPEL`. Anota el número de lote. Si falta material disponible, revisa el almacén y las reservas.

---

# Validación en el taller

## ¿Dónde está mi pedido?

Cambia al perfil **Operario de producción** en la misma pestaña. Abre **Producción** y busca `PED-21-B`. La fila muestra el número de lote, las referencias, el proceso, la etapa actual y el avance. Pulsa **Abrir**.

## Resolver una incidencia

1. En **Revisar arte**, pulsa **Abrir caso** y describe el problema, por ejemplo: «El archivo B no tiene sangrado». El lote queda bloqueado.
2. Cuando recibas el archivo correcto, pulsa **Resolver caso** y registra la solución. El historial conserva ambas acciones. Resolver el caso no aprueba la etapa.
3. Pulsa **Validar etapa**, revisa cada control y escribe el resultado. Solo podrás aprobar cuando todos los controles estén en verde y hayas escrito la descripción.

![Validación de arte con los controles completos](controles.png)

## Completar y comprobar el lote

Repite la validación para **Preparar archivo**, **Imprimir** y **Control de calidad**. La última aprobación registra dos unidades de `SC-MILLAR` en el almacén del lote: una por diseño. El historial conserva fechas, responsables y observaciones.

Como propietario, comprueba el **Kardex** de papel y de producto terminado. Ambos movimientos incluyen el número del lote.

> **Para ajustar los controles:** en Fabricación crea una nueva versión visual de la plantilla y escribe un control por línea en cada etapa. Revisa la actualización de la ruta y guarda. Los lotes ya iniciados mantienen sus controles originales.

---

# Tamaños y máquinas por etapa

Entra como **Propietario global** y abre **Configuración del taller**. También puedes entrar desde una ficha con **Tamaño y máquinas**. Busca `SC-MILLAR`.

## 1. Define qué vas a fabricar

**Tamaño base** reúne ancho y alto finales en milímetros, sangrado por lado y piezas por unidad vendida. Las variantes heredan estos valores. Si un acabado se vende en otro formato, pulsa **Tamaño propio**. Para recuperar los valores del producto pulsa **Usar base**.

![Tamaño base y asignación de máquinas](maquinas.png)

## 2. Asigna cada equipo

- En **Gestionar máquinas**, registra una **impresora** con su formato máximo de entrada, margen, separación, giro de las piezas y merma. Usa **Auxiliar** para equipos como una guillotina o una estación de preprensa.
- En **Máquinas por etapa**, pulsa **Asignar** o **Cambiar**. Elige un equipo por nombre o deja la tarea en **Manual**. Solo una impresora calcula el papel por variante. Si no aparece la etapa, pulsa **Ver ruta** y revisa su activación en Fabricación.
- En **Editar plancha**, selecciona la materia prima y las medidas reales del pliego. El pliego debe caber en la impresora y la pieza debe caber dentro de los márgenes.

## 3. Comprueba el efecto de un cambio

Con los valores de la página 10, cambia la merma de **Offset 01** del 3 % al 10 %. Para dos diseños, los 84 pliegos de tiraje requieren ahora 9 adicionales: **93 en total**. Prueba con referencias nuevas y restaura el 3 % al terminar.

> La configuración de una máquina se comparte entre los SKU vinculados. Los lotes iniciados conservan la revisión anterior. Si una actualización de ruta retira una etapa asignada, revisa el aviso y vuelve a vincular su equipo antes de producir.

---

# De la venta a la cola de producción

Cada unidad vendida por cupos ocupa un lugar en una plancha. El sistema agrupa variantes del mismo producto cuando coinciden el papel, las medidas, el tiraje, la ruta y los equipos. **Tarjetas y calendarios nunca se mezclan**, aunque usen la misma máquina.

## 1. Configura el producto

Como propietario, abre **Configuración del taller → Ventas a producción**. Selecciona el SKU de referencia que aporta la plancha y los equipos a las variantes sin configuración propia. Usa toda la capacidad o define un máximo de cupos. El ejemplo de Supercupos ya está activo.

## 2. Prueba una venta de tres cupos

1. En **Planificación de producción → Producción → Programar plancha**, elige `SC-MILLAR`, la sede Supercupos y **2 cupos**. Nombra la plancha «Turno A». Puedes programar más turnos con sus propios límites.
2. Cambia a **Mateo · Cajero POS de Supercupos**. Abre caja y vende **1** unidad de `SC-MILLAR` y **2** de `SC-MILLAR-B`. Cotiza y confirma la venta.
3. Abre **Producción** como operario. Si la cola estaba vacía antes del ejemplo, verás la primera plancha llena y la siguiente con un cupo. Sin programación previa, la venta abre su propia plancha.

![Cola de Supercupos con una plancha llena y otra pendiente](colas.png)

## 3. Produce y entrega

En **Ver plancha**, comprueba los pedidos y pulsa **Iniciar producción**. Se descuentan los insumos. Por cada impresora pasa primero la plancha que se llenó primero. Termina sus controles para liberar la máquina. Planificación puede ajustar los cupos de la siguiente plancha al tiraje deseado, sin excluir ventas ya asignadas.

Al aprobar la última etapa, el sistema reserva cada variante para su pedido. En **Pedidos de sede → Confirmados → Ver pedido** puedes revisar cada plancha y recibir abonos. Para entregar debes completar todos los cupos y dejar el saldo en cero.

> Usa la misma pestaña para cambiar de perfil. Solo se encolan ventas confirmadas en el POS de esta demo. Los borradores y las cotizaciones no ocupan cupos.
