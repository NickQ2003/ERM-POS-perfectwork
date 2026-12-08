# POS por sede: acceso con contraseña

`/pos` usa una API de autenticación separada de la consola administrativa. Para
probarla en un entorno aislado, aplica las migraciones hasta `head`, crea una sede con
`POST /api/v1/pos/sites` y asigna a un usuario existente un perfil con
`POST /api/v1/pos/sites/{site_id}/assignments` (`user_id`, `profile`). Ambas
operaciones requieren una sesión administrativa de propietario global. La creación
de sede requiere `company_id` y `name`. El acceso POS no habilita operaciones comerciales.

Para administrar estas operaciones sin scripts, entra en
**Administración → Sedes POS**. Desde ahí puedes crear o deshabilitar sedes,
asignar y revocar perfiles, y consultar o configurar el alcance de inventario.
**Administración → Usuarios y roles** permite preparar las cuentas existentes
que luego se asignan a una sede.

| Flujo | Evidencia y límite |
| --- | --- |
| Selección de sede, inicio y cambio de perfil | Acceso POS real probado en Chrome antes del rediseño; cambiar de sede exige un nuevo login. |
| Catálogo, precios e imágenes | Administración por canal en la consola; el POS solo consulta variantes publicadas para su empresa y disponibilidad de la sede configurada. |
| Pedido, stock, reserva y liberación | El piloto permite consultar stock y crear borradores propios de la sede. La reserva y liberación siguen en los flujos administrativos. |
| Apertura, consulta y cierre de caja | El flujo POS declarativo es por sede y está separado de la caja administrativa por empresa. |

## Contrato de acceso

La única autenticación del operador será **correo y contraseña**, sin MFA, códigos,
ni un proveedor adicional de identidad. Se reutiliza la cuenta existente, pero
una sesión POS no da acceso a la consola administrativa, ni viceversa. La sede
activa se elige explícitamente, incluso si solo hay una opción.

| Operación | Contrato |
| --- | --- |
| `GET /api/v1/pos/sites` | Antes del login: solo `id` y `name` de sedes habilitadas para POS. No devuelve asignaciones, usuarios ni perfiles. |
| `POST /api/v1/pos/auth/login` | Recibe `site_id`, `email` y `password`. Devuelve el token POS, `expires_at` en UTC, la sede (`id`, `name`) y el nombre del perfil asignado. Credenciales incorrectas, cuenta inactiva o falta de asignación: mismo `401` y mensaje genérico. Aplica el límite de intentos existente. |
| `POST /api/v1/pos/auth/logout` | Recibe el token POS y revoca esa sesión. El cliente descarta el token aunque no pueda confirmar la revocación remota. |
| `GET /api/v1/pos/auth/me` | Devuelve sede y perfil de la sesión POS vigente. |

El adaptador del frontend traduce `expires_at` a milisegundos para `expiresAt` y
mantiene el token en memoria. No existe una operación para cambiar la sede de una
sesión: el operador sale y vuelve a entrar con sus credenciales. No se impone una
sesión única por sede ni por usuario. El servidor toma la sede de la sesión, no de
un parámetro que el cliente pueda cambiar. La revocación de la asignación debe
invalidar el acceso POS sin esperar a que expire el token.

## Operaciones del piloto aislado

Los perfiles `cajero` y `supervisor` son los únicos habilitados para estos
flujos. Cada flag está apagado por defecto; activarlo solo en el entorno de
pruebas mientras no se apruebe la operación real.

| Flag de API | Función de piloto |
| --- | --- |
| `APP_POS_CASH_ENABLED=true` | Consultar, abrir y cerrar una caja declarativa por sede. Una caja abierta por sede; sin pagos ni conciliación. |
| `APP_POS_INVENTORY_ENABLED=true` | Consultar variantes activas publicadas para POS y sus cantidades de inventario. |
| `APP_POS_ORDERS_ENABLED=true` | Crear, consultar y editar borradores de la sede, sin reservar ni descontar existencias, sin cobros y sin acceso al directorio global de clientes. |

Para inventario, el propietario global configura primero
`PUT /api/v1/pos/inventory/sites/{site_id}/stock-scope` con `owner_party_id` y
`location_id`. Dos sedes pueden compartir deliberadamente esa pareja: sus
consultas leen el mismo saldo físico. La sede, la empresa y el canal de un
borrador los fija el servidor a partir de la sesión. Las mutaciones del POS
usan `Idempotency-Key`.

La edición `PUT /api/v1/pos/orders/{order_id}/items` envía `items` y
`expected_items`, ambos como listas de `{variant_id, quantity}` con cantidades
decimales en texto. Se conserva al menos una variante activa y publicada para
POS. Si otro operador cambió las líneas desde que se abrieron, la API
responde `409`; se debe abrir de nuevo el borrador antes de aplicar cambios.

El alcance y las decisiones del piloto se registran en
[plan-avance.md](plan-avance.md). Las ventas, los cobros y la publicación
pública quedan fuera de este corte.

## Demo aislada de venta de stock

Con `APP_ENVIRONMENT=test`, `APP_TEST_STOCK_CONFIRMATION_ENABLED=true` y los
tres flags del piloto activos, `/pos` permite revisar el total en COP y
confirmar un pedido de stock. La caja debe estar abierta: el servidor
valida precio y cantidades y toma la pareja titular–ubicación de la sede.
Confirmar reserva; entregar consume esa reserva y registra la salida física.

En **Pedidos de stock confirmados** se registran abonos en efectivo
ficticios. Para esta demo la entrega exige saldo cero. El comprobante es
interno y la conciliación compara cierre declarado contra apertura más
abonos de la caja. El [diagrama de venta](diagramas/03_pos_inventory_e2e.mmd)
también enumera las operaciones objetivo de fabricación, cancelaciones y
devoluciones, que aún no son parte de esta demo.

En la demo local, consulta `venta-demo.env` en la raíz para la URL y el
usuario ficticio. Elige **PerfectWork · Punto de venta demo**, abre caja y
añade el artículo `DEMO-TAR-001` (12.500 COP por unidad). La misma cuenta
puede consultar **Supercupos · Punto de venta demo** (9.000 COP por unidad)
para ver que el precio cambia y la disponibilidad del almacén es la misma.

El recorrido con cantidades y resultados esperados está en la
[guía de pruebas manuales en Docker](pruebas-demo-docker.md).
