# Confirmación experimental con reserva de stock

`POST /api/v1/orders/{order_id}/confirm-stock` permanece deshabilitado temporalmente y
responde `503`. No retirar ese guard hasta aprobación explícita después de revisión.

Si se aprueba habilitarlo, el contrato implementado es deliberadamente limitado: únicamente
pedidos draft con hasta 100 líneas, variantes activas `sellable` publicadas para compañía y
canal, precio COP activo único y positivo, una asignación explícita de propietario natural y
ubicación por línea, y stock físico suficiente. Productos con plantilla BOM (fabricación o
personalización) no se infieren ni confirman. Se rechaza total COP cuyo producto precio ×
cantidad no sea exactamente representable a dos decimales; no se aplica redondeo comercial.

La confirmación, sus reservas, snapshots, recibo idempotente y evento de auditoría se escriben
en una transacción; fallar cualquiera revierte todo. El recibo de reserva conserva la vista
completa `ReservationView`. Advisory locks de inventario son los compartidos con movimientos;
las filas de catálogo se bloquean vía locks advisory por UUID ordenados y precios/publicación
comparten lock por variante/compañía/canal con su ruta de escritura. La respuesta no copia
datos personales ni texto libre del cliente.

El tamaño del payload limita allocations a 100; se rechazan pedidos con más de 100 líneas,
que pueden existir por las rutas de edición draft. No hay limitador distribuido de frecuencia
para este endpoint; antes de habilitarlo se debe decidir una política y almacenamiento de
rate-limit. La ruta no representa pago, efecto de caja ni venta fiscal.
