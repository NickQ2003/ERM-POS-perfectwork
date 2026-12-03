# POS por sede: acceso con contraseña

`/pos` usa una API de autenticación separada de la consola administrativa. Para
probarla en un entorno aislado, aplica las migraciones hasta `head`, crea una sede con
`POST /api/v1/pos/sites` y asigna a un usuario existente un perfil con
`POST /api/v1/pos/sites/{site_id}/assignments` (`user_id`, `profile`). Ambas
operaciones requieren una sesión administrativa de propietario global. La creación
de sede requiere `company_id` y `name`. El acceso POS no habilita operaciones comerciales.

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
| `APP_POS_ORDERS_ENABLED=true` | Crear y consultar borradores de la sede, sin reservar ni descontar existencias, sin cobros y sin acceso al directorio global de clientes. |

Para inventario, el propietario global configura primero
`PUT /api/v1/pos/inventory/sites/{site_id}/stock-scope` con `owner_party_id` y
`location_id`. Dos sedes pueden compartir deliberadamente esa pareja: sus
consultas leen el mismo saldo físico. La sede, la empresa y el canal de un
borrador los fija el servidor a partir de la sesión. Las mutaciones del POS
usan `Idempotency-Key`.

El alcance y las decisiones del piloto se registran en
[plan-avance.md](plan-avance.md). Las ventas, los cobros y la publicación
pública quedan fuera de este corte.
