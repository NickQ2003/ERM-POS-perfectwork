# Guía de pruebas manuales: PerfectWork · Supercupos en Docker

## 1. Abrir la demo

1. Abre [`venta-demo.env`](../venta-demo.env) en la raíz del proyecto. Es un
   archivo local excluido de Git. Contiene `NEXUS_DEMO_URL` para el POS y
   `NEXUS_MANUFACTURING_URL` para la ficha del pendón.
2. Para entrar a la consola administrativa, usa la misma dirección del POS cambiando
   `/pos` por `/app`. Entra con `APP_OWNER_EMAIL` y `APP_OWNER_PASSWORD`.
3. Para el POS, usa `APP_OPERATOR_EMAIL` y `APP_OPERATOR_PASSWORD`. Elige
   explícitamente la sede antes de pulsar **Iniciar sesión POS**. Puedes usar dos
   pestañas, una para la consola y otra para el POS.

| Datos iniciales | Fixture mínimo |
| --- | --- |
| Cuentas | Un propietario y un operador. El operador tiene el rol `operador_demo`, sin permisos de consola. |
| Empresas y sedes | **PerfectWork · Demo**, sede **PerfectWork · Punto de venta demo**, perfil Cajero. **Supercupos · Demo**, sede **Supercupos · Punto de venta demo**, perfil Supervisor. Es la misma cuenta operativa. |
| Inventario | **Titular ficticio de inventario** y **Almacén compartido · Demo**. Una recepción inicial de 100 unidades. |
| Artículo de venta | **Pack de tarjetas · Demo** (`DEMO-TAR-001`). Precio POS: 12.500 COP en PerfectWork y 9.000 COP en Supercupos. Los dos consultan el mismo saldo. |
| Fabricación | **Pendón fabricable · Demo** (`DEMO-PEN-001`), materia prima **Lona base de muestra** (`DEMO-LONA-MP`). Una receta sellada, un pipeline y dos procesos: Diseño e Impresión. |
| Historial al iniciar | Sin clientes, pedidos, cobros, reservas ni cajas abiertas o cerradas. Comprueba los resultados con lo que tú registres. |

Haz primero la prueba POS si quieres reproducir exactamente los saldos de la
siguiente sección. Las pruebas de escritura posteriores dejan sus registros.

## 2. POS: venta de stock, abonos, entrega y cierre

1. Entra en **PerfectWork · Punto de venta demo** con la cuenta operativa.
   Debe aparecer el perfil **Cajero** y **Sin caja abierta**.
2. Ingresa `50000` en **Importe declarado al abrir (COP)** y pulsa
   **Registrar apertura**. Debe aparecer **Caja abierta**.
3. En **Catálogo disponible**, ubica `DEMO-TAR-001`: 12.500 COP por unidad,
   100 físicas, 0 reservadas y 100 disponibles. Pulsa **Añadir** y
   **Crear borrador** con cantidad `1`. En **Borradores recientes**, pulsa
   **Editar**, cambia **Cantidad DEMO-TAR-001** a `2` y pulsa **Guardar
   cambios**. El saldo sigue igual.
4. En **Borradores recientes**, elige **Revisar confirmación** en tu pedido.
   Comprueba que el total es **25.000 COP**. Pulsa **Confirmar y reservar**.
   Debe haber **100 físicas, 2 reservadas y 98 disponibles**. El pedido ya no
   aparece en Borradores recientes.
5. En **Pedidos de stock confirmados**, abre el pedido si no está seleccionado.
   Comprueba el **Comprobante interno**: pagado `0` y saldo `25000`.
   **Registrar entrega** debe estar deshabilitado. Registra un
   **Abono en efectivo** de `10000`; el saldo pasa a `15000`. Registra otro de
   `15000`; el saldo pasa a `0` y se habilita la entrega.
6. Pulsa **Registrar entrega**. Espera **Entregado**, 98 unidades físicas,
   0 reservadas y 98 disponibles. Recargar la página y volver a entrar debe
   permitir consultar el mismo pedido y sus dos abonos; no vuelve a descontar.
7. Pulsa **Actualizar caja** y verifica **Efectivo esperado: 75000.00 COP**.
   Declara `75000` al cerrar y pulsa **Registrar cierre**. La diferencia
   del último cierre debe ser **0.00 COP**.
8. Pulsa **Cerrar sesión o cambiar de sede**. Entra en **Supercupos · Punto de
   venta demo** con las mismas credenciales. Comprueba el perfil **Supervisor**,
   el precio de 9.000 COP, el mismo saldo de 98 disponibles y que no aparecen
   el pedido ni la caja de PerfectWork.

## 3. Consola: catálogo, clientes y pedidos

1. **General → Inicio**: desde `/app` abre la barra lateral y comprueba que
   puedes navegar a Comercial, Operaciones, Administración y **Acceso rápido
   → Punto de venta**. El enlace al POS abre su propio ingreso.
2. **Comercial → Catálogo**: busca `Pack de tarjetas`, pulsa **Abrir ficha**
   y recorre **Datos**, **Variantes** y **Precios y publicación**. Busca la
   variante `DEMO-TAR-001` y el canal `pos`; comprueba los dos precios según
   empresa. En **Imágenes**, sube opcionalmente un PNG o JPEG de hasta 5 MiB,
   revisa la vista previa y retíralo. El producto fabricable y la lona no
   están publicados para el POS. Para probar metadatos, crea una categoría
   `Muestra` y un atributo `Acabado de prueba` desde **Categorías y atributos**;
   luego asocia `Muestra` desde **Datos → Asociación de categorías** en la ficha.
3. **Comercial → Clientes**: en **Agregar cliente**, crea `Cliente de prueba`,
   búscalo y comprueba que aparece en la lista. Puedes editarlo y guardar
   sus cambios. Usa **Dar de baja** solo después de probar el siguiente paso;
   el cliente no dispone de reactivación desde esta pantalla.
4. **Comercial → Pedidos · borrador**: elige **PerfectWork · Demo**, canal
   `pos`, `Cliente de prueba` si lo creaste, **Pack de tarjetas · Demo**,
   variante `DEMO-TAR-001` y cantidad `1`. Pulsa **Crear borrador** y busca
   el pedido en el listado de esa empresa. Comprueba que crear el borrador
   administrativo no reserva stock ni crea un pedido visible en el POS de
   una sede.

## 4. Consola: inventario, caja administrativa y fabricación

1. **Operaciones → Inventario**: selecciona **Titular ficticio de inventario**,
   **Almacén compartido · Demo** y la variante `DEMO-TAR-001`. Pulsa **Consultar
   stock**. Tras la venta del apartado 2, el saldo debe ser 98 y el kardex
   mostrar la recepción inicial y la salida de 2. Para probar reservas, registra
   `1` con referencia `PRUEBA-MANUAL-01` y motivo `Prueba de reserva`. El físico
   permanece igual y el disponible baja una unidad. Pulsa **Liberar** y
   confirma la liberación completa; se restaura el disponible. Opcionalmente,
   registra **Recepción** de `1` y **Salida** de `-1`, con un motivo para cada
   una: el saldo vuelve al anterior y se conservan ambos movimientos.
2. **Operaciones → Sesiones de caja**: elige **PerfectWork · Demo**, registra
   una apertura de `10000`, selecciona esa sesión en el historial y declara
   un cierre de `10000`. Verifica que esta caja administrativa figura como
   cerrada. Sus importes no afectan a la caja de la sede del apartado 2.
3. **Operaciones → Plantillas workflow**: abre **Diseño · Demo**, pulsa
   **Consultar versión 1** y revisa `Verificar dimensiones → Aprobar archivo`.
   Repite con **Impresión · Demo**. Cada plantilla tiene una definición
   versionada con dos pasos y una transición.
4. **Operaciones → Recetas BOM**: en **Versiones y simulación**, elige
   `DEMO-PEN-001` y **Versión 1**. En **Cantidad a producir**, escribe `2` y
   pulsa **Calcular requerimientos**. El valor teórico esperado es **2,2 m de
   lona** (1,1 m por pendón). La simulación no crea movimientos ni reservas.
5. Abre `NEXUS_MANUFACTURING_URL`. En **Fabricación** consulta el pipeline
   inicial **Diseño → Impresión** y selecciona el pendón en **Variante para la
   receta**. Debe aparecer **Última receta sellada: versión 1**. Para probar el
   versionado, sube **Impresión** y pulsa **Guardar nueva versión**. Consulta
   la versión `1` en **Ver versión anterior**; debe conservar el orden inicial.
   Guardar una versión no lanza producción.

## 5. Consola: configuración, roles y sedes

1. **Administración → Configuración**: comprueba las dos empresas, el titular
   persona natural y la ubicación compartida en **Entidades registradas**.
   Después de hacer pruebas, revisa **Eventos de operación** y **Auditoría de
   altas** para verificar qué operaciones quedaron registradas.
2. **Administración → Usuarios y roles → Roles y permisos por servicio**:
   revisa `operador_demo`, que no requiere permisos de consola. Si quieres
   probar un permiso delegado, crea `consulta_demo` con **Consultar usuarios**.
   En **Usuarios**, crea `lector-demo@example.test` con una contraseña
   ficticia de al menos 12 caracteres y selecciona **Rol obligatorio**.
   En una ventana privada, entra con el lector: debe consultar usuarios sin
   ver el formulario de alta. Prueba esta cuenta al final si quieres
   mantener las dos cuentas iniciales durante el recorrido de venta.
3. **Administración → Sedes POS → Administrar**: revisa cada sede. Comprueba
   el mismo usuario con perfiles distintos y la misma pareja titular–ubicación.
   Para probar revocación, entra al POS de Supercupos, revoca la asignación de
   esa sede desde la consola y pulsa **Actualizar caja** en el POS. El acceso debe
   invalidarse. Vuelve a asignar el operador como **Supervisor** en Supercupos
   y confirma que solo puede volver con un nuevo ingreso.

## 6. Docker y repetición del entorno

La demo activa es el proyecto Compose **`nexus-venta-demo`**. Desde la raíz,
estos comandos consultan el estado, los logs y el puerto sin imprimir el
archivo de credenciales:

```bash
D="$(cat "$TMPDIR/opencode/nexus-venta-path.txt")"
nexus_demo() {
  docker compose -p nexus-venta-demo --env-file "$D/demo.env" \
    -f "$D/compose.yaml" -f "$D/ports.yaml" "$@"
}
nexus_demo ps
nexus_demo logs --tail=30 api
nexus_demo port web 5173
```

Para volver a levantar la misma demo detenida, usa
`nexus_demo up -d --no-build --wait`. Verifica el puerto con
`nexus_demo port web 5173`: Compose puede reasignarlo y tendrás que abrir la
nueva dirección. El arranque conserva los datos.

El [script de datos mínimos](../apps/api/scripts/seed_venta_demo.py) sirve
para poblar **una base demo nueva**, migrada y con su propietario ya
creado. Usa `python3 apps/api/scripts/seed_venta_demo.py venta-demo.env`
solo cuando el archivo apunte a esa instancia nueva, en loopback y
`APP_ENVIRONMENT=test`. El script rechaza una instancia ya poblada e imprime
la URL de fabricación de la nueva base.

**Fuera de esta prueba:** órdenes de fabricación ejecutables, consumo real
de materiales, impresión, cancelaciones, devoluciones y pagos reales.
