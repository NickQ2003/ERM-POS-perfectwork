# POS por sede: corte de frontend

`/pos` no admite acceso real hasta contar con autenticación POS en la API. Los tests
inyectan un adaptador ficticio; no se usa el login administrativo como alternativa.

| Flujo | Evidencia y límite |
| --- | --- |
| Selección de sede, inicio y cambio de perfil | Interfaz con adaptador simulado; cambiar de sede exige un nuevo login. |
| Catálogo, precios e imágenes | Consola administrativa existente; no equivale al catálogo visible por sede POS. |
| Pedido, stock, reserva y liberación | Hay cobertura de backend para flujos existentes y stock compartido entre canales; falta verificar todo bajo sesión POS. |
| Apertura, consulta y cierre de caja | Flujo administrativo por empresa; no se expone al POS hasta validar alcance por sede en el servidor. |

## Siguiente corte: backend

1. Definir sede, su empresa y sus ubicaciones de stock sin confundirlas con canales web ni duplicar inventario. La lista previa al login debe incluir solo identificador y nombre de sedes habilitadas, no perfiles ni cuentas.
2. Modelar asignación usuario–sede–perfil. Validar credenciales y asignación antes de emitir una sesión POS ligada a una sola sede. Separar sus permisos de los administrativos; no imponer unicidad de sesión por sede.
3. Validar en cada operación perfil vigente y alcance de sede. Probar acceso cruzado denegado incluso si se cambia el identificador en la petición, y que un token POS no habilite operaciones administrativas.
4. Implementar expiración, revocación y auditoría sin registrar credenciales ni tokens. Probar cierre, cambio de sede con credenciales nuevas y pérdida de acceso al retirar la asignación.
5. Conectar el adaptador real y repetir las pruebas con PostgreSQL y navegador antes de habilitar operaciones. Ventas, cobros y publicación siguen fuera de este corte.
