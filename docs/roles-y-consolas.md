# Roles, permisos y consolas de PerfectWork · Supercupos

## Flujo para el propietario

1. En **Administración → Usuarios y roles → Roles y permisos por servicio**,
   escribe el nombre y la descripción del rol. Selecciona acciones en cada
   servicio. La etiqueta **Solo el propietario** indica que esa acción no se
   puede conceder a otro rol en esta versión.
2. Guarda el rol. Si la cuenta solo va a operar el POS, elige explícitamente
   **Crear sin permisos de consola**.
3. En **Usuarios**, registra el correo y la contraseña inicial, y selecciona el
   rol. La consola bloquea el alta hasta que exista un rol elegible.
4. Si corresponde, en **Sedes POS** asigna la cuenta a una sede como Cajero o
   Supervisor. Los cuatro pasos administrativos usan la misma sesión.

Este corte permite delegar **Consultar usuarios**, **Consultar roles** y
**Consultar sesiones de caja**. El alta desde la consola asigna el rol para
todas las empresas. El catálogo muestra las acciones de los otros módulos y
sus restricciones; su delegación efectiva se incorpora por módulo.

En la API, `POST /api/v1/roles` recibe `name`, `description` y `permission_ids`.
`POST /api/v1/users` recibe `email`, `password` y `role_id`. La lista de
acciones y su disponibilidad se consultan en `GET /api/v1/permissions/catalog`.

## Plan y criterios de aceptación

1. **Identidades reservadas.** Un `owner` de negocio y, como máximo, una cuenta
   técnica `owner_dev` separada. El propietario administra toda la consola con
   la misma sesión. La cuenta técnica se provisiona fuera del formulario y no
   recibe acceso a datos de negocio ni a una sede por el nombre del rol. Si
   existen varios propietarios legados, resolverlo explícitamente antes de
   aplicar la restricción; no eliminar ni promover cuentas automáticamente.
2. **Roles → Permisos por servicio.** Crear un rol con nombre, descripción y
   una selección explícita de acciones. Organizar por módulo, con textos como
   «Ver catálogo», «Crear productos» o «Dar de baja productos». Indicar los
   efectos y el alcance, y distinguir las acciones reservadas del propietario
   de las que pueden delegarse. Guardar rol y permisos en una transacción.
3. **Usuarios.** Crear la cuenta solo después de crear un rol delegable.
   Exigir un rol al enviar el formulario y guardar cuenta y asignación en una
   transacción. Un perfil POS requiere además una asignación a una sede; el
   perfil no se obtiene de un rol administrativo.
4. **Autorización real.** Auditar por endpoint qué permisos aplica el servidor.
   Mostrar como delegables solo acciones verificadas; un registro en el
   catálogo de permisos no convierte una ruta reservada del propietario en una
   ruta delegable. Incorporar delegación adicional por módulo después de cubrir
   alcance, lectura/escritura y pruebas de rechazo. No activar en silencio
   concesiones históricas que antes no tenían efecto.
5. **Verificación.** Probar alta sin rol, creación atómica, permisos efectivos
   y denegados, unicidad del propietario, y recorrido en Chrome: crear rol,
   revisar sus permisos y crear un usuario sin cerrar la sesión del propietario.
   Los cambios se prueban primero en una demo aislada.

**Decisión de alcance:** «todos los poderes del propietario» significa
administrar los módulos disponibles de la consola. El acceso de operador sigue
requiriendo una sesión POS por sede. No se comparte un token administrativo
con el POS ni se habilitan ventas, cobros o publicación pública.

### Textos que deben orientar la selección

| Acción visible | Qué autoriza | Qué no implica |
| --- | --- | --- |
| Ver catálogo | Consultar fichas y variantes del catálogo. | Editar productos, precios o publicación. |
| Crear productos | Registrar productos y sus datos iniciales, según el contrato del módulo. | Desactivar o editar productos existentes. |
| Editar productos | Cambiar datos del producto; el precio o la visibilidad se explican aparte si tienen un permiso propio. | Crear, desactivar o publicar automáticamente. |
| Dar de baja productos | Retirar un producto del catálogo activo conservando su historial cuando la operación lo permite. | Borrado definitivo de datos. |
| Consultar sesiones de caja | Ver aperturas, cierres e importes declarados de las empresas autorizadas. | Abrir, cerrar, cobrar ni consultar caja POS de otra sede. |
| Asignar perfil POS | Vincular una cuenta existente a una sede. | Conceder un rol administrativo o sustituir el ingreso POS. |

La tabla especifica el lenguaje de la interfaz. Cada fila solo se ofrece como
seleccionable cuando la API puede hacer cumplir ese permiso.

### Orden para ampliar la delegación

1. **Catálogo.** Delegar consulta, alta, edición y baja de productos y
   variantes por separado. Tratar precios, visibilidad e imágenes como
   acciones independientes. Mostrar al usuario solo las acciones que su rol
   puede usar.
2. **Comercial.** Separar lectura y baja de clientes de lectura, creación y
   edición de borradores. Validar el alcance de empresa al cargar o modificar
   un pedido.
3. **Operaciones.** Separar en inventario la consulta, los movimientos y las
   reservas. En caja, validar la empresa antes de delegar apertura o cierre.
   Probar consulta y cambios de BOM y flujos de trabajo por separado.
4. **Administración.** Revisar cuáles acciones de configuración pueden
   delegarse. Mantener el control de los roles reservados y el
   provisionamiento técnico fuera del editor.

Cada capacidad se habilita en el editor al comprobar el permiso en la API, su
efecto en la interfaz, la denegación sin ese permiso y, cuando corresponda,
la denegación al operar sobre otra empresa o sede.

La demo anterior tiene dos propietarios ficticios porque se crearon cuentas
de auditoría en distintos recorridos. La nueva regla se prueba en una base
aislada nueva; no se modifica ni se elige por inferencia una cuenta del
entorno anterior.

### Provisionamiento técnico

Desde `apps/api`, `python -m app.modules.identity.seed_owner` prepara al
propietario de negocio con `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD`.
`python -m app.modules.identity.seed_owner_dev` prepara la cuenta técnica
opcional con `APP_OWNER_DEV_EMAIL` y `APP_OWNER_DEV_PASSWORD`. Las variables
se suministran al entorno que ejecuta el comando; los valores no se guardan
en Git. Repetir el provisionamiento de la misma cuenta no crea otra.

## 1. Flujo entre las consolas

Los diagramas de la siguiente entrega separan
[navegación](diagramas/01_navigation.mmd),
[arquitectura del backend](diagramas/02_backend_architecture.mmd),
[venta POS e inventario](diagramas/03_pos_inventory_e2e.mmd) y
[motor de producción](diagramas/04_production_engine.mmd). Los flujos de
negocio describen el objetivo; el [plan de avance](plan-avance.md) indica qué
está disponible en la demo y qué falta.

El mapa siguiente describe únicamente **navegación**. Los accesos
administrativo y POS son entradas independientes.

```mermaid
flowchart TD
    Login["Ingreso administrativo · /login"] --> Admin["Consola administrativa"]
    Admin --> General["General · Inicio"]
    Admin --> Comercial["Comercial"]
    Admin --> Operaciones["Operaciones"]
    Admin --> Administracion["Administración"]
    Admin --> Rapido["Acceso rápido · Punto de venta"]
    Comercial --> Catalogo["Catálogo · variantes, precios por canal e imágenes"]
    Comercial --> Clientes["Clientes"]
    Comercial --> Pedidos["Pedidos en borrador"]
    Operaciones --> Stock["Inventario · movimientos, reservas y liberación"]
    Operaciones --> Caja["Caja administrativa · por empresa"]
    Operaciones --> BOM["Recetas BOM · simulación"]
    Operaciones --> Workflow["Plantillas de workflow · versiones"]
    Administracion --> Config["Configuración · empresas, titulares y ubicaciones"]
    Administracion --> Roles["Usuarios y roles · permisos por servicio"]
    Administracion --> Sedes["Sedes POS · perfiles y alcance de inventario"]
    EntradaPOS["Entrada directa · /pos"] --> LoginPOS["Ingreso POS · sede + correo + contraseña"]
    Rapido -->|"enlace"| EntradaPOS
    LoginPOS --> POS["Consola POS · sesión ligada a la sede"]
    POS --> CajaPOS["Caja declarativa de la sede"]
    POS --> StockPOS["Disponibilidad POS · consulta"]
    POS --> BorradorPOS["Pedidos de la sede"]
```

## 2. Casos de uso

```mermaid
flowchart LR
    Owner["Propietario de negocio"] --> Role["Crear rol y revisar permisos por servicio"]
    Owner --> User["Crear usuario con rol existente"]
    Role -. "requisito" .-> User
    Owner --> Setup["Configurar empresa, titular, ubicación y sede"]
    Owner --> Assign["Asignar o revocar perfil POS"]
    User -. "cuenta existente" .-> Assign
    Setup -. "sede existente" .-> Assign
    Owner --> Business["Operar módulos administrativos"]
    Dev["Owner dev · cuenta técnica"] --> Bootstrap["Provisionamiento técnico fuera de la consola"]
    Staff["Usuario administrativo delegado"] --> Work["Usar acciones autorizadas por la API"]
    Operator["Cajero o supervisor"] --> SignIn["Entrar a una sede asignada"]
    SignIn --> Shift["Abrir, consultar o cerrar caja de su sede"]
    SignIn --> Availability["Consultar disponibilidad"]
    SignIn --> Draft["Crear o editar borrador de su sede"]
    SignIn --> Exit["Cerrar sesión para cambiar de sede"]
    NoAssignment["Cuenta sin asignación"] --> Reject["Acceso POS denegado"]
```

## 3. Diagrama relacional

Relaciones principales del piloto. `USER_ROLE` guarda roles administrativos;
`POS_ASSIGNMENT` guarda el perfil operativo por sede. La asociación
`POS_SITE_STOCK_SCOPE` no crea una copia de las existencias.

```mermaid
erDiagram
    USER ||--o{ USER_ROLE : tiene
    ROLE ||--o{ USER_ROLE : se_asigna
    ROLE ||--o{ ROLE_PERMISSION : concede
    PERMISSION ||--o{ ROLE_PERMISSION : define
    USER ||--o{ AUTH_SESSION : inicia
    USER ||--o{ POS_ASSIGNMENT : recibe
    POS_SITE ||--o{ POS_ASSIGNMENT : delimita
    USER ||--o{ POS_SESSION : inicia
    POS_SITE ||--o{ POS_SESSION : delimita
    COMPANY ||--o{ POS_SITE : opera
    PARTY ||--o| COMPANY : identifica
    COMPANY ||--o{ CASH_SESSION : registra
    POS_SITE ||--o{ POS_CASH_SESSION : registra
    POS_SITE ||--o| POS_SITE_STOCK_SCOPE : configura
    PARTY ||--o{ POS_SITE_STOCK_SCOPE : es_titular
    LOCATION ||--o{ POS_SITE_STOCK_SCOPE : ubica
    PARTY ||--o{ INVENTORY_BALANCE : posee
    LOCATION ||--o{ INVENTORY_BALANCE : almacena
    PARTY ||--o{ INVENTORY_MOVEMENT : posee
    LOCATION ||--o{ INVENTORY_MOVEMENT : registra
    CATALOG_VARIANT ||--o{ INVENTORY_MOVEMENT : mueve
    PARTY ||--o{ INVENTORY_RESERVATION : posee
    LOCATION ||--o{ INVENTORY_RESERVATION : ubica
    CATALOG_VARIANT ||--o{ INVENTORY_RESERVATION : reserva
    CATALOG_PRODUCT ||--o{ CATALOG_VARIANT : contiene
    CATALOG_PRODUCT ||--o{ CATALOG_PRODUCT_MEDIA : ilustra
    CATALOG_PRODUCT ||--o{ CATALOG_PRODUCT_CATEGORY : clasifica
    CATALOG_CATEGORY ||--o{ CATALOG_PRODUCT_CATEGORY : agrupa
    CATALOG_VARIANT ||--o{ INVENTORY_BALANCE : cuantifica
    CATALOG_VARIANT ||--o{ CHANNEL_PRODUCT : publica
    COMPANY ||--o{ CHANNEL_PRODUCT : publica
    CATALOG_VARIANT ||--o{ CHANNEL_PRICE : valora
    COMPANY ||--o{ CHANNEL_PRICE : fija
    COMPANY ||--o{ ORDER : registra
    POS_SITE o|--o{ ORDER : origina
    CUSTOMER o|--o{ ORDER : solicita
    ORDER ||--|{ ORDER_ITEM : contiene
    CATALOG_VARIANT ||--o{ ORDER_ITEM : identifica
    CATALOG_VARIANT ||--o{ BOM_TEMPLATE : producto_resultante
    BOM_TEMPLATE ||--o{ BOM_VERSION : versiona
    BOM_VERSION ||--o{ BOM_COMPONENT : contiene
    CATALOG_VARIANT ||--o{ BOM_COMPONENT : insumo
    USER ||--o{ WORKFLOW_TEMPLATE : registra
    WORKFLOW_TEMPLATE ||--o{ WORKFLOW_VERSION : versiona
    CATALOG_PRODUCT ||--o{ PRODUCT_PIPELINE_VERSION : configura
    PRODUCT_PIPELINE_VERSION ||--|{ PRODUCT_PIPELINE_PROCESS : ordena
    WORKFLOW_VERSION ||--o{ PRODUCT_PIPELINE_PROCESS : fija_version
    ORDER ||--o{ ORDER_PAYMENT : registra_abono
    POS_CASH_SESSION ||--o{ ORDER_PAYMENT : contabiliza
    ORDER_ITEM o|--o| INVENTORY_RESERVATION : vincula_stock
```
