# Rediseño NEXUS en React

Referencia visual: `~/Downloads/nexus-prototipo.html`. La fuente de verdad
funcional son las rutas, formularios, permisos y contratos de la aplicación
actual. El HTML es una referencia de diseño, no código para portar literalmente.

## Arquitectura

- Evolucionar `apps/web` sobre React, TypeScript, Vite y React Router. Mantener
  las URLs de los módulos, la carga diferida y los clientes autenticados existentes.
- Usar `AppLayout` para el menú administrativo y una capa común de estilos
  para navegación, encabezados, tablas, formularios y estados. Extraer componentes
  compartidos cuando haya usos concretos. Usar un solo conjunto de iconos.
- Dar a la ficha de catálogo una URL recuperable, por ejemplo
  `/app/catalogo/:productId?seccion=variantes`, sin romper `/app/catalogo`.
  La ruta consume `GET /api/v1/catalog/products/{product_id}` con el mismo
  payload del listado y espera 404 para inexistente/eliminado, según contrato
  coordinado. No usar coincidencias del listado como sustituto de GET.
- Mantener `/login` y `/pos` separados. POS exige sede, correo y contraseña;
  el servidor devuelve el perfil. Cambiar sede requiere cerrar sesión.
- Conservar las políticas actuales de fechas, decimales, COP, imágenes
  privadas y separación por canal. Usar datos de prueba solo en recursos
  aislados; los ejemplos del HTML no pasan al código operativo.

## Orden y puntos de revisión

1. Navegación y ficha de catálogo: validar con el usuario la dirección visual
   en escritorio y móvil antes de trasladarla a otros módulos.
2. Login y POS: validar por Chrome con API real, una cuenta con dos perfiles,
   una sede sin asignación y cambio de sede con credenciales nuevas.
3. Módulos restantes: migrar uno por uno y ejecutar sus pruebas. Después de
   cada grupo, probar la navegación y los flujos con datos ficticios.
4. Cierre: revisar teclado, foco, contraste, estados y regresiones; publicar
   únicamente en la demo aislada para revisión.

## Límites

Este rediseño no incorpora ventas, cobros, caja por sede, publicación pública
ni ejecución de workflows. Usuarios y roles y administración de sedes no se
anuncian como pantallas operativas sin integración verificada. Las secciones
informativas de Ventas, Producción, Consumo y Nómina quedan fuera del menú
principal, con sus rutas existentes preservadas.

## Criterios de diseño y revisión

Aplicar estas referencias como guías de trabajo; NEXUS sigue siendo la
referencia visual y la consola operativa define la densidad.

- **[Taste Skill](https://github.com/leonxlnx/taste-skill):** alinear títulos,
  filtros y tablas en una retícula común; usar una jerarquía tipográfica y un
  solo acento. No trasladar recursos propios de una landing a la consola.
- **[Emil Kowalski](https://github.com/emilkowalski/skills):** mantener
  navegación, búsqueda y escritura inmediatas. Reservar transiciones breves
  para cambios de contexto como abrir un panel, respetar movimiento reducido y
  probar nombres largos, correos extensos y pantallas estrechas.
- **[Impeccable](https://github.com/pbakaus/impeccable):** revisar primero la
  claridad de la ficha de producto y después contraste, foco, desbordamiento y
  estados. Corregir los problemas que impidan operar antes del pulido estético.

Capturar la ficha de Catálogo y el ingreso POS a 1440, 768 y 390 px. Revisar
también con teclado: apertura y cierre del menú, retorno de foco tras un
diálogo y acceso a las acciones de tabla. El navegador y las pruebas de la
aplicación son la evidencia de aceptación; la revisión visual no sustituye la
validación con la API.

## Riesgos

| Riesgo | Cómo se verifica |
| --- | --- |
| Un cambio visual rompe la lógica del módulo | Conservar pruebas y contratos existentes; probar guardado y recarga con API real. |
| Un panel pierde el foco o el menú oculto recibe Tab | Verificar apertura, Escape, retorno de foco y navegación con teclado en móvil y escritorio. |
| Precios, filtros o importes cambian de significado | Comparar datos antes y después del rediseño, incluidas fechas límite y cantidades decimales. |
| Se confunde la sesión POS con la administrativa | Probar ambos accesos y verificar aislamiento con la API. |

Lista ejecutable: [todo.md](todo.md).
