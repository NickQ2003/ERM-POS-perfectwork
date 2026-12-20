# PerfectWork · Supercupos · Demo UX/UI V2

Prototipo funcional autónomo para evaluar la experiencia administrativa multempresa de PerfectWork y Supercupos. Basado en `UX_UI_FUNCTIONAL_CONTEXT.md` (corte db0371b del 10 de diciembre de 2026) y el árbol de rutas del ZIP original `apps/web`. No es una compilación de React ni una aplicación conectada al backend. No requiere instalar dependencias para abrir la demo.

## Abrir y probar

1. Abra [Canvas en Docker](http://127.0.0.1:5173/app) con el Compose del repositorio, o ejecute `python3 build.py` en este directorio y abra `PerfectWork_Demo.html` en Chrome, Chromium, Edge o Firefox. El archivo contiene CSS y JavaScript, sin dependencias externas.
2. Elija un perfil de demo para completar la cuenta y el espacio, y pulse **Ingresar a la demo**. Elija **Propietario global** para configurar catálogo, inventario y fabricación. Los accesos `/login` y `/pos` muestran solo los perfiles de consola y de punto de venta, respectivamente.
3. **Cambiar perfil** permite alternar entre administración, cajero, supervisor y los perfiles de consulta. Cada uno ve sus módulos y acciones. El perfil se conserva al recargar la misma pestaña; **Salir del perfil** vuelve a la selección.
4. **Guía rápida** inicia el recorrido de la pantalla actual. **Anterior** y **Siguiente** cambian el paso; **Ver aquí** lleva al control resaltado. Dentro de un formulario o del canvas, **Guía** abre la ayuda de esa operación. Cerrar la ayuda no guarda ni descarta el formulario. **Reiniciar demo** restaura los datos originales.
5. El estado se conserva localmente con `localStorage`. Si no hay espacio se rechaza la operación. Trabaja en una sola pestaña: no hay sincronización entre usuarios ni pestañas.

### Trabajar con listas y rutas
En **Catálogo**, busca por producto, presentación o SKU. La cabecera de la ficha contiene los datos compartidos. Cambia la variante para consultar sus ofertas, existencias y fabricación. **Ver Kardex** conserva el titular y el almacén de la fila. **Configurar ruta** y **Configurar materiales** abren la sección correspondiente del SKU elegido.

Los botones de información explican el término y su relación con otros datos. Pasa el ratón, usa Tab o toca el botón para ver la explicación. Pulsa Escape o toca fuera para cerrarla.

En Fabricación, Inventario, Empresas y sedes, Caja administrativa y Pedidos de sede, las tarjetas separan las tareas. Pulsa **Ver todo** para comparar las secciones. Las tablas largas muestran seis registros por página y el buscador filtra todas las páginas. En teléfonos, las filas se muestran como tarjetas con etiquetas.

La flecha de cada sección minimiza o expande su contenido. **Ocultar descripciones** simplifica la vista y se recuerda en este navegador. En Auditoría y en las versiones de fabricación, las notas explican los cambios. En Catálogo, Inventario y borradores, abre el registro seleccionado para buscar por nombre o código y pulsa una fila.

En Fabricación, comprueba el producto y la ruta seleccionada antes de abrir **Editar ruta en canvas**. Arrastra un proceso o usa **Antes** y **Después**. Para elegir una sola variante, pulsa **Ninguna** en esa etapa y activa la que necesitas. Revisa las conexiones y pulsa **Guardar revisión**.

### Crear y asignar roles

Como propietario, abre **Usuarios y roles → Roles → Crear rol**. Escribe un nombre, usa un ejemplo o selecciona consultas individuales. **Comercial**, **Operaciones** y **Finanzas** reemplazan la selección del editor. **Sin permisos** permite comenzar de cero o crear un rol sin acceso a la consola.

- **Por empresa:** Pedidos administrativos y Caja administrativa. Selecciona una o varias empresas, o **Todas, incluidas las futuras**. El editor no permite guardar un permiso de este tipo sin definir el alcance.
- **Globales:** Catálogo, Clientes, Inventario, Fabricación, Empresas y sedes, Usuarios, Roles y Auditoría. Cada tarjeta describe los datos visibles. Seleccionar Usuarios no implica poder consultar la lista de roles, ni al contrario.
- **Taller · escritura:** planificar y validar son permisos independientes globales. Los diez permisos de consulta siguen siendo de lectura. Para vender o gestionar la caja de una tienda usa **Asignaciones POS**.

Revisa la vista previa y guarda. En la fila del rol pulsa **Asignar**, busca la cuenta y comprueba el rol que vas a reemplazar. También puedes elegir el rol al crear la cuenta. **Editar** afecta a todas las cuentas que usan el rol; **Duplicar** permite adaptarlo sin cambiar el original. Comprueba el resultado con **Cambiar perfil**.

### Recorrido comercial de referencia (datos iniciales)
- Propietario: catalogue las tarjetas de presentación (`DEMO-TAR-001`) con $12.500 COP PerfectWork y $10.000 COP Supercupos por pack, inventario inicial 100 en almacén central (20 en almacén auxiliar independiente).
- Andrea: sesión POS de PerfectWork; apertura $50.000; agregue dos packs, cotice $25.000 y confirme. Stock físico 100, reservado 2, disponible 98. Registre abonos de $10.000 y $15.000 y entregue. Físico 98, reservado 0. Cierre $75.000, diferencia cero.
- Mateo: sesión POS de Supercupos (asignado como cajero), verá el stock disponible 98 y un precio diferente, sin acceso al pedido ni la caja de PerfectWork. También tiene asignación de supervisor en PerfectWork.
- Laura: lectura de caja administrativa de PerfectWork. Camila: lectura de usuarios y roles. El owner tiene acceso POS solo a Supercupos en los datos de ejemplo.
- Propietario: catálogo, clientes, borradores administrativos, inventario, configuración de fabricación, cajas administrativas, empresas/sedes, roles y auditoría. Puede registrar datos ficticios y cambiar asignaciones.

## Qué está implementado en la demo

- Layout responsive, menú según permisos, cambio de contexto comercial, dashboard calculado sobre datos locales.
- Catálogo global: alta y edición de datos, baja, variantes, categorías, definiciones de atributos, imágenes privadas locales, historial de precios y publicación por empresa/canal, stock y configuración por SKU.
- Directorio de clientes y borradores multilínea administrativos sin reserva ni cobro.
- Inventario por titular/ubicación/SKU, movimientos, Kardex, reservas y liberación manual, consulta de reservas consumidas.
- Plantillas versionadas, rutas base y propias por variante, selección de versión, orden y activación de procesos/pasos, versiones BOM y cálculo teórico.
- Caja administrativa por empresa, caja POS por sede, carrito multilínea, borrador, cotización, confirmación atómica local, abonos, entrega, cierre y diferencia.
- Alta de empresas, titulares, ubicaciones y sedes, roles delegados, cuentas ficticias, asignación y revocación de perfiles POS, auditoría local.

## Producción local

En **Configuración del taller** el propietario puede buscar un SKU, definir el tamaño base (ancho, alto, sangrado y piezas por unidad) y sobrescribirlo en cada variante. **Usar base** vuelve a activar la herencia. **Máquinas por etapa** muestra la ruta efectiva del SKU; las asignaciones identifican la plantilla, versión y etapa. Si una etapa asignada deja de pertenecer a la ruta, el sistema bloquea nuevos lotes hasta retirar la asignación anterior.

En **Gestionar máquinas** registra impresoras y equipos auxiliares. Una impresora por SKU define los límites de entrada, margen, separación, giro y merma. El papel y su formato real se eligen por variante. El giro afecta a las piezas, no al sentido de entrada del pliego. Sin impresora se conservan los valores manuales. Los equipos auxiliares identifican el puesto de trabajo sin duplicar el consumo. Cada lote guarda las máquinas y sus revisiones, las medidas y el plan usados al inicio.

1. **Catálogo** permite crear la primera variante junto al producto. Cada SKU admite una imagen propia o hereda la principal. En **Configurar plancha**, elegir un SKU de materia prima contado en pliegos. La BOM adicional se expresa en unidades de inventario por unidad terminada, sin conversión automática.
2. **Fabricación** define las etapas activas y sus controles (uno por línea). Las ramas activas se validan en serie, respetando las dependencias. Si son alternativas excluyentes, activar solo la deseada en la ruta.
3. **Planificación de producción** → **Producción** → **Nueva producción**. Probar `SC-MILLAR`, dos referencias únicas en líneas separadas y una unidad por cupo. Cada referencia representa un diseño, sin enlace automático a POS. El ejemplo usa parámetros ilustrativos de máquina y papel. La cuadrícula uniforme compara dos orientaciones si se permite el giro. Por eje caben `floor((pliego − 2 × margen + separación) / (pieza + 2 × sangrado + separación))`. Cada diseño ocupa `floor(capacidad / cupos)` posiciones; el tiraje y luego los pliegos adicionales se redondean hacia arriba. El área no entregada incluye recortes, excedentes y merma.
4. Iniciar fija el plan. En la etapa de impresión, **Verificar insumos** exige confirmar máquina y cada material antes del descuento único. Sin impresora, se verifica en la primera etapa. La última aprobación ingresa unidades terminadas. Revisar ambos movimientos por número de lote en Kardex.

### Ventas automáticas y colas

En **Configuración del taller → Ventas a producción**, activa el producto y selecciona un SKU de referencia con plancha, ruta e impresora. Sin límite explícito se utiliza la capacidad física. Las variantes sin pliego o equipos propios toman esos datos de referencia. El precio y la publicación POS se configuran por SKU y empresa. Los dos SKU `SC-MILLAR` y `SC-MILLAR-B` están publicados en Supercupos con precios ficticios.

- Al **confirmar** en POS, cada unidad entera abre un cupo. Un borrador o cotización no entra en cola. El pedido puede combinar reservas normales y producción. Los borradores administrativos no son ventas.
- **Planificación → Producción → Programar plancha** crea líneas futuras con nombre, origen y cupos. Se llena primero la más antigua compatible; el exceso abre otra automáticamente. La clave de agrupación incluye producto, empresa, titular, almacén, papel, geometría, tiraje, etapas y equipos versionados. Los distintos SKU conservan sus recetas y pedidos. Cambiar parámetros no reescribe una línea anterior. Si ya no recibirá ventas, ajusta sus cupos a los vendidos. Solo se pueden retirar líneas vacías.
- **Operario → Producción → Ver plancha** permite iniciar la primera llena por impresora. La máquina queda ocupada hasta finalizar el lote. Se consumen pliegos una sola vez más los componentes BOM de cada unidad. Al terminar se reservan las salidas por pedido y SKU. La entrega exige todas las reservas y saldo cero.
- **Nueva producción** sigue disponible para trabajos manuales externos a la cola. Las pruebas en perfiles distintos deben hacerse en una misma pestaña.

### Trabajo por etapas

- En **Usuarios y roles → Usuarios → Etapas**, el propietario habilita tareas por producto y versión para cuentas con **Validar producción**. Este permiso por sí solo no asigna tareas. En el detalle del lote, **Asignar** limita una etapa a una cuenta habilitada. Planificación conserva la vista general y el propietario administra todas las etapas.
- En el POS, **Cliente entrega arte** permite indicar cuántos cupos necesitan diseño. Cada uno queda apartado en la plancha hasta registrar su aprobación. La cuenta de diseño del ejemplo puede presentar un arte, registrar cambios y documentar la aprobación del cliente. La demo conserva referencias de arte y observaciones, sin portal externo de aprobación.
- En productos por cupos, un millar ocupa una posición, incluso si el límite comercial es menor que la capacidad física. Las posiciones no vendidas no se reutilizan para repetir un diseño. En trabajos sin cola se conserva el reparto de posiciones por diseño.
- **Guardar avance** conserva controles parciales y notas. El siguiente responsable recibe el lote al aprobar todos los controles y cerrar los casos. Los lotes anteriores a esta actualización ya descontaron materiales al inicio y no repiten ese movimiento.

![Verificación de impresora y pliegos en el taller](../../../docs/guia-demo/verificar.png)

## Pruebas ejecutadas

- `node --test test_model.js test_workshop.js test_queues.js test_stages.js` — modelo, planchas, permisos, diseño, casos, colas y movimientos.
- `python test_browser.py` y `python test_canvas.py` — recorridos con Playwright sobre el HTML generado.
- El ZIP original incluye los registros `model-results.txt`, `browser-results.txt` y `canvas-results.txt`.
- Para reproducir las pruebas de navegador se necesita Python, Playwright y Chromium. Ajuste `executable_path` de `test_browser.py` a la instalación local si no existe `/usr/bin/chromium`.
- `python build.py` regenera el HTML a partir de `model.js`, `app.js` y `style.css`.

## Decisiones y límites

- Los colores, nombres de cuentas, empresas adicionales permitidas y ejemplos son decisiones del prototipo; no representan un manual de marca o datos reales. Las dos sedes iniciales son ficticias.
- Los controles de acceso y las operaciones son una simulación en JavaScript. No constituyen una frontera de seguridad real, autenticación, autorización servidor ni persistencia transaccional concurrente. No se ha conectado `/api/v1`, no se ha modificado el repo remoto ni se han ejecutado las suites React/API originales. La exportación de frontend es anterior al corte funcional; el documento define el comportamiento actual de referencia.
- Caja administrativa y POS no se mezclan; web solo representa un canal de oferta/borrador. El circuito POS de referencia es experimental en entorno test, no está aprobado para dinero real.
- La producción es una simulación local. No hay fabricación automática por guardar BOM o ruta, conexión a máquinas, checkout web, facturación DIAN, pasarela, devolución/reembolso, compras, nómina ni transferencias atómicas.
- Guardarraíles propuestos: impedir liberación manual de reservas de venta y cambios de origen de stock cuando hay pedidos confirmados pendientes o caja abierta; se necesita aprobación e implementación equivalente en backend. La lectura de reservas consumidas es una extensión local (la API administrativa actual no la expone). El dashboard calcula indicadores locales; no hay API de agregados. El rol de identidad con ámbito solo de empresa no muestra listados globales; la experiencia de permisos por empresa requiere confirmar los contratos reales.
- El modelo permite solapar vigencias, pero impide cotizar si no hay precio único positivo. No incorpora edición destructiva de vigencias ni cancelación/expiración inexistentes. Los movimientos son locales y no se prueban reintentos HTTP, idempotencia real ni concurrencia.
- La interfaz de imágenes incluye validación de tipo/tamaño y decodificación; no se ejecutó una batería de pruebas de archivos. Esta demo no cubre todas las variantes de CRUD, validaciones y errores del backend original. No es certificación de producción.

## V2.1 — Canvas de fabricación
En **Productos y variantes**, busca por nombre o SKU y selecciona la fila. **Biblioteca de procesos** permite buscar plantillas por nombre. Dentro de la ruta, puedes buscar plantillas al agregar un proceso; dentro de una receta, puedes buscar insumos por nombre o SKU. Las revisiones y versiones se seleccionan en tablas con la fila activa identificada.

Desde Fabricación, `+ Nueva versión visual` permite nombrar cada etapa y elegir su cantidad de variantes (de 1 a 100). Las variantes se numeran y se conectan automáticamente con la etapa siguiente. Puedes darles nombres propios de forma opcional. Las versiones anteriores conservan sus conexiones.

**Eliminar de la biblioteca** retira la plantilla seleccionada del catálogo de procesos disponibles. Las rutas que ya la usan conservan la versión fijada.

Selecciona **Ruta base** o un SKU. Con **Agregar a esta ruta** puedes incorporar la plantilla seleccionada en la biblioteca. Si la ruta ya usa una versión anterior, pulsa **Revisar actualización**: Canvas carga la nueva configuración en el editor, conserva los interruptores de las etapas que siguen existiendo y aplica el cambio al pulsar **Guardar revisión**. Actualizar la ruta base llega a los SKU que la heredan; un SKU con ruta propia conserva su revisión.

En **Editar ruta en canvas**, usa los interruptores para definir qué variantes de etapa necesita el producto o SKU. El diagrama conecta las variantes activas y salta los grupos completamente omitidos. La configuración no ejecuta órdenes ni consume materiales.

Pruebas reproducibles: `python build.py`, `node test_model.js`, `python test_browser.py` y `python test_canvas.py` (Chromium y Playwright).
