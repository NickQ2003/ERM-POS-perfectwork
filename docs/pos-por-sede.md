# POS por sede: acceso con contraseña

`/pos` usa una API de autenticación separada de la consola administrativa. Para
probarla en un entorno aislado, aplica la migración `0023`, crea una sede con
`POST /api/v1/pos/sites` y asigna a un usuario existente un perfil con
`POST /api/v1/pos/sites/{site_id}/assignments` (`user_id`, `profile`). Ambas
operaciones requieren una sesión administrativa de propietario global. La creación
de sede requiere `company_id` y `name`. El acceso POS no habilita operaciones comerciales.

| Flujo | Evidencia y límite |
| --- | --- |
| Selección de sede, inicio y cambio de perfil | Interfaz con adaptador simulado; cambiar de sede exige un nuevo login. |
| Catálogo, precios e imágenes | Consola administrativa existente; no equivale al catálogo visible por sede POS. |
| Pedido, stock, reserva y liberación | Hay cobertura de backend para flujos existentes y stock compartido entre canales; falta verificar todo bajo sesión POS. |
| Apertura, consulta y cierre de caja | Flujo administrativo por empresa; no se expone al POS hasta validar alcance por sede en el servidor. |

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

### Orden de implementación

1. Definir sede, su empresa y sus ubicaciones de stock sin confundirlas con canales web ni duplicar inventario. La lista previa al login debe incluir solo identificador y nombre de sedes habilitadas, no perfiles ni cuentas.
2. Modelar asignación usuario–sede–perfil. Validar credenciales y asignación antes de emitir una sesión POS ligada a una sola sede. Separar sus permisos de los administrativos; no imponer unicidad de sesión por sede.
3. Validar en cada operación perfil vigente y alcance de sede. Probar acceso cruzado denegado incluso si se cambia el identificador en la petición, y que un token POS no habilite operaciones administrativas.
4. Implementar expiración, revocación y auditoría sin registrar credenciales ni tokens. Probar cierre, cambio de sede con credenciales nuevas y pérdida de acceso al retirar la asignación.
5. Conectar el adaptador real y repetir las pruebas con PostgreSQL y navegador antes de habilitar operaciones. Ventas, cobros y publicación siguen fuera de este corte.
