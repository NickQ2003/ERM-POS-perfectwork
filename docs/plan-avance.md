# Plan de avance — PerfectWork y Supercupos

**Primera entrega propuesta:** consola administrativa verificada en la
demo aislada, con una demostración separada del acceso POS por sede.
**Segunda entrega:** piloto POS de caja por sede, antes de conectar pedidos e
inventario a los operadores. La activación comercial requiere otra aprobación.

El catálogo administrativo ya distingue a Supercupos mayorista, PerfectWork
minorista y POS. El inventario es compartido; el ámbito de operación del POS no
cambia quién es titular del stock. La demo administrativa y el código local
están en cortes distintos. Las últimas suites reportaron 176 pruebas de backend
y 100 de frontend; esos resultados no verifican un despliegue nuevo.

## 1. Cerrar la ficha de producto y verificar el acceso POS

Dos líneas independientes que pueden avanzar en paralelo:

- [x] **Catálogo.** Preservar los cambios locales de la barra
  lateral, el panel y la galería. La ficha `/app/catalogo/:productId` lee por ID
  y opera Datos, Variantes, Precios/publicación e Imágenes usando los handlers
  existentes; las secciones se conservan en la URL. Pruebas de frontend y
  typecheck pasan. Falta recorrido con API integrada y revisión visual/teclado en
  navegador (1440, 768 y 390 px), incluyendo Atrás/recarga, SKU duplicado,
  vigencias y PNG.
- [x] **Acceso POS en navegador.** Aplicar las migraciones en un entorno
  aislado, preparar dos sedes con perfiles distintos para una cuenta y una
  tercera sin asignación. Probar inicio con sede explícita, rechazo sin
  asignación, salida y nuevo ingreso, revocación y separación con la consola
  administrativa. No conectar acciones comerciales a esta sesión todavía.

**Punto de revisión:** mostrar ficha, menú y acceso POS con datos ficticios.
Validar el patrón visual de la ficha antes de replicarlo en los demás módulos.

## 2. Completar la consola y autorizar operaciones POS

- [x] **Frontend administrativo**, en un corte conservador de presentación: migrar
  Clientes y Pedidos; Inventario y Caja; luego BOM, Workflows y Configuración.
  Verificar cada grupo contra la API preservando cantidades, fechas, filtros,
  permisos y estados de error, vacío y carga. Resolver los problemas de foco y
  confirmación detectados en navegador. La caja administrativa sigue siendo
  por empresa.
- [x] **Backend POS**, después de verificar el acceso: definir qué puede hacer
  cada perfil y qué recursos corresponden a cada sede. Proteger cada operación
  en el servidor. Probar con PostgreSQL que la sede se toma de la sesión y que
  cambiar un ID en la petición no permite leer ni escribir en otra sede. Probar
  también el rechazo tras perder la asignación.

**Punto de revisión:** la consola puede entregarse aun si la matriz de permisos
POS sigue pendiente. La interfaz no se considera prueba de autorización.

## 3. Piloto operativo POS

- [x] **Caja por sede.** Para este piloto se permite una caja abierta por sede.
  Con permisos explícitos, conectar apertura, consulta y
  cierre declarativos. Verificar dos sedes, acceso cruzado denegado, auditoría y
  reintentos sin duplicar la operación.
- [x] **Pedidos en borrador e inventario.** Conectar consulta de stock y
  borradores mediante rutas POS autorizadas. Vincular los recursos de inventario
  a la sede según las reglas aprobadas, sin duplicar saldos. Validar un recorrido
  con datos ficticios: abrir caja, consultar variante, crear borrador y cerrar
  caja. Comprobar en el POS que se reflejan las reservas y liberaciones hechas
  en la consola administrativa. El piloto no crea reservas desde el POS; la
  confirmación de stock sigue limitada a pruebas hasta su aprobación.
- [x] **Preparar demo del piloto.** Ejecutar regresión de frontend y PostgreSQL,
  verificaciones de navegador y restauración de una copia en un entorno
  separado.
- [ ] **Validación de usuarios.** Revisar la demo con los operadores y acordar
  los criterios de uso real. No se ha solicitado habilitar producción.

## Decisiones que no frenan la primera entrega

| Pendiente | Cuándo se necesita |
| --- | --- |
| Matriz de permisos por perfil y relación sede–caja–ubicación | Antes de conectar operaciones POS. |
| Confirmación de ventas, cancelaciones, abonos y reglas de pedidos mixtos | Antes de habilitar esos flujos; sin inferir reglas desde los casos de prueba. |
| Almacenamiento de objetos y reglas de publicación de imágenes | Antes de exponer imágenes a tiendas. Una vista previa interna no requiere abrir canales públicos. |
| Etapas de fabricación, precios personalizados, pasarela y alcance de nómina | Se priorizan por separado conforme a [decisiones.md](decisiones.md) y [alcance.md](alcance.md). |

Por cada corte: formato, lint, tipado, pruebas y build del frontend cuando
aplique; suite aislada de backend si cambia la API; comprobación del recorrido
real antes de actualizar la demo; commits locales por alcance verificado. No
usar datos reales ni modificar el stack principal para estas pruebas.

Detalle del rediseño: [plan](../tasks/plan.md) y [tareas](../tasks/todo.md).
Detalle de autenticación POS: [pos-por-sede.md](pos-por-sede.md).

## Decisiones de implementación del piloto (2026-12-02)

Estas decisiones guían el desarrollo y la demo con datos ficticios; no son
autorización de operación real ni sustituyen los bloqueos de negocio.

| Decisión | Motivo y criterio de revisión |
| --- | --- |
| La ficha de producto tendrá una lectura por ID en la API administrativa. | La ficha debe abrir al recargar y desde un enlace aunque el producto no esté en la página seleccionada. Mantener el permiso de propietario global y las mismas reglas de baja del listado. |
| Login administrativo y POS comparten la presentación visual y mantienen sesiones independientes. | El mismo idioma visual no da acceso de una sesión a otra. POS mantiene sede explícita, contraseña sin MFA y nuevo ingreso al cambiar de sede. |
| La primera caja POS es declarativa y admite una abierta por sede. | Simplifica la prueba de apertura/cierre con operadores concurrentes. No limita las sesiones de usuario y no cambia la caja administrativa por empresa. |
| El piloto declara acceso de caja para `cajero` y `supervisor`; los demás perfiles no reciben permisos implícitos. | Ambos perfiles pueden consultar, abrir y cerrar su caja en este corte. No se asignan atribuciones administrativas, ventas o cobros. Extender la matriz solo cuando se añada una operación concreta. |
| La sede se obtiene de la sesión autenticada. | Los IDs enviados por el cliente no pueden cambiar el ámbito. Sede operativa, empresa vendedora, propietario y ubicación de stock siguen siendo conceptos distintos. |
| La disponibilidad del piloto usa una pareja titular–ubicación configurada por sede. | Dos sedes podrán apuntar al mismo saldo físico sin crear copias. Sin configuración no se consulta stock de forma implícita. El operador solo ve el catálogo publicado para POS en su empresa. |
| Los borradores POS se vinculan a la sede al crearse. | `cajero` y `supervisor` podrán consultar y crear borradores de su sede. No se asigna una sede histórica por inferencia ni se abre el directorio global de clientes a esos operadores. Crear borrador no reserva ni descuenta inventario. |

### Verificaciones registradas

- **Acceso POS (`0871afa`):** Chrome en un stack desechable comprobó selección
  obligatoria, ingreso con perfil de caja, cierre y reingreso con perfil de
  supervisión. La API rechazó sedes sin asignación y comprobó revocación y que
  las sesiones de consola y POS no son intercambiables.
- **Demo integrada:** Chrome recorrió la ficha por URL, recarga y Atrás,
  sin desbordamiento horizontal en Datos a 1440, 768 y 390 px. Verificó guardar
  precios en dos canales, previsualizar y retirar un PNG, elegir sede, recibir
  perfiles distintos con la misma cuenta, y abrir/cerrar caja y crear un
  borrador desde POS. La API confirmó stock compartido, reintento de borrador
  sin duplicación y rechazo de lectura de borradores de otra sede.
- **Consola administrativa:** las nueve pantallas principales se abrieron en
  Chrome sin desbordamiento general a 1440, 768 y 390 px. Un escaneo axe en
  Inicio, Catálogo e Inventario detectó contraste bajo en un rótulo de sección;
  se corrigió y el segundo escaneo no encontró infracciones bajo las reglas
  ejecutadas. Esto no equivale a una auditoría completa de accesibilidad.
- **Regresión:** 185 pruebas de backend con PostgreSQL aislado y 115 de
  frontend aprobadas. Ruff, mypy, Prettier, ESLint, tipado y build pasaron.
- **Restauración aislada:** `pg_dump` y `pg_restore` en una base separada
  conservaron la revisión `0026_pos_order_site`, las sedes y el borrador de
  prueba. Esto no acredita restauración en infraestructura de producción.

## Cierre de vacíos del piloto (2026-12-05)

- **Administración de sedes:** separar el listado administrativo del
  descubrimiento público. El propietario global puede consultar sedes
  deshabilitadas, ver asignaciones revocadas y configurar el stock explícito.
  Asignar de nuevo a una persona reactiva una asignación revocada sin
  reactivar sus sesiones anteriores. La consola expone Sedes POS y Usuarios y roles.
- **Edición POS:** conservar los IDs de las líneas que siguen en el borrador.
  Requerir el estado anterior de sus líneas, comprobarlo manteniendo el
  bloqueo de la orden y devolver conflicto si quedó obsoleto. Repetir la misma
  solicitud con la misma clave no duplica efectos. No editar pedidos ajenos ni
  afectar reservas, saldos, caja o cobros.
- **Pruebas:** 189 pruebas y controles de backend pasaron en PostgreSQL
  aislado; tras ajustar la revocación al reactivar asignaciones, se repitieron
  42 pruebas focalizadas. El frontend pasó 117 pruebas, formato, lint,
  tipado y compilación.
- **Demo del corte:** Chrome comprobó el alta de una sede, la lectura de
  asignaciones y del alcance configurado, y la edición de un borrador POS.
  Se repitieron los recorridos de catálogo, cambio de sede y apertura/cierre.
  La API confirmó que reintentar una edición devuelve el mismo resultado,
  que los datos obsoletos reciben `409` y que otra sede recibe `404`.

## Administración de roles y permisos (2026-12-07)

- El propietario crea primero el rol desde **Roles y permisos por servicio**.
  El formulario muestra el nombre, la descripción y las acciones en español.
  El alta de usuarios exige un rol y guarda ambas entidades en la misma
  transacción. Las cuentas solo POS pueden usar un rol sin permisos de consola.
- La base limita las identidades globales a un `owner` de negocio y un
  `owner_dev` técnico opcional. La migración exige intervención si ya hay
  duplicados; no elige una cuenta ni cambia asignaciones previas.
  En PostgreSQL aislado se comprobaron los rechazos de una segunda asignación
  para ambos roles.
- El corte permite delegar las consultas de usuarios, roles y caja. Las
  acciones de catálogo y de los otros servicios que siguen bajo guardas de
  propietario se muestran como reservadas. Ampliar la delegación requiere
  aplicar los permisos por endpoint y verificar su alcance.
- En Chrome se creó un rol y luego un usuario con una sola sesión del
  propietario. Una segunda sesión con el rol ficticio pudo consultar usuarios
  y no vio el alta ni pudo consultar roles. El flujo se comprobó también a
  390 px. La demo aislada conserva sus credenciales ficticias en
  `rbac-demo.env`, excluido de Git.
- Verificación del corte: 191 pruebas de API en PostgreSQL aislado y 117 de
  frontend; formato, lint, tipado, compilación web y sintaxis Mermaid correctos.
- [Plan, recorrido y diagramas Mermaid de consolas, casos de uso y datos](roles-y-consolas.md).

## Siguiente entrega: venta y fabricación en entorno aislado

1. **Venta de stock POS.** Mostrar precio vigente y disponibilidad. Confirmar
   un borrador con caja abierta utilizando la confirmación compartida de pedidos.
   Derivar empresa, sede, titular y ubicación en el servidor; rechazar cambios
   de líneas/precio, stock insuficiente, sedes ajenas y reintentos que cambien
   la operación. La confirmación fija el precio y reserva; no descuenta el
   saldo físico. Demo sobre PostgreSQL aislado con confirmación solo en `test`.
2. **Cobro y entrega de stock.** Probar abonos internos, saldo pendiente y
   salida contra la reserva en un recorrido ficticio. Mantener estados
   financiero y de entrega separados de la confirmación comercial.
3. **Fabricación.** Configurar desde producto un pipeline aprobado y una BOM
   por variante; ejecutar una orden con esas versiones fijas, consumir su
   reserva una vez, asociar identificadores de impresión y registrar salida
   a producto terminado. Validar con un proceso ficticio.

El orden anterior permite mostrar la venta de stock antes de definir las
etapas reales de planta. Pasarela, conciliación real, cancelaciones y
devoluciones con efecto comercial, reglas de pedidos mixtos y cambios al
contrato de autenticación requieren sus propias decisiones de negocio.

**Venta de stock verificada en la demo:** en Chrome a 390 px, una cuenta
ficticia abrió caja, cotizó 2 unidades, confirmó la reserva, registró dos abonos,
entregó contra las reservas y cerró con diferencia cero. PostgreSQL comprobó
reintentos y aislamiento por sede. La entrega de esta demo exige pago completo.
Las tiendas, las pasarelas y la confirmación fuera de `test` no se habilitaron.

**Primer corte de configuración de fabricación:** reutilizar plantillas y
versiones de workflows como procesos universales y sus pasos internos. Desde
la ficha de producto, guardar una lista ordenada de versiones concretas como
una nueva revisión de demostración; consultar revisiones anteriores sin
cambiarlas. Mostrar la BOM vigente de cada variante desde el módulo existente.
Guardar el pipeline por sí solo no libera órdenes ni reserva materiales.
En Chrome se verificó guardar dos revisiones con distinto orden, consultar el
historial y leer la BOM sellada del pendón ficticio. Suite final: 193 pruebas
de backend y 119 de frontend; formato, lint, tipado y build verificados.

**Siguiente corte de fabricación:** vincular la orden de producción a su línea
comercial y fijar las versiones elegidas del pipeline y la BOM al liberarla.
El recorrido será con reservas y consumos trazables, operarios autorizados e
identificadores de impresión. La tabla real de procesos, las reglas de consumo
y los permisos de planta siguen pendientes de aprobación.
