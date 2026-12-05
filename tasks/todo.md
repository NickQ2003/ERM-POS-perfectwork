# Tareas del rediseño NEXUS

Comandos desde `apps/web`: `npm run check`, `npm run format:check`,
`npm run build`. Usar Chrome con perfil aislado para comprobaciones de UI.

| Estado | Tarea y archivos principales | Dependencia | Aceptación y verificación |
| --- | --- | --- | --- |
| ✓ | **1. Barra lateral y base visual** — `layouts/AppLayout.tsx`, `app/modules.ts`, `styles/` | — | Navegación agrupada, iconos con nombre, sección activa y menú móvil. El recorrido en Chrome comprobó abrir el menú con Enter y devolver el foco con Escape. |
| ◐ | **2. Listado de catálogo** — `pages/CatalogPage.tsx` | 1 | Búsqueda, paginación, alta, edición y baja implementadas; falta validación con API integrada. |
| ✓ | **3. Ficha de producto** — `app/routes.tsx`, `pages/CatalogPage.tsx`, `pages/CatalogPage.css` | 2 | Datos, variantes, precios/publicación e imágenes operan dentro del ID de ruta. Chrome con API real verificó enlace directo, Atrás, recarga, guardado de dos precios y alta/baja de PNG. Pendiente aprobación visual de usuarios. |
| ✓ | **4. Ingresos** — `pages/LoginPage.tsx`, `pages/PosPage.tsx` | 1 | Chrome con API real: ingreso administrativo por Enter, sede obligatoria en POS, perfiles por sede y logout antes del cambio. |
| ◐ | **5. Clientes y pedidos** — `pages/CustomersPage.tsx`, `pages/DraftOrdersPage.tsx` | 3 | Estilos migrados y verificados por pruebas. Falta recorrido administrativo con API en Chrome. |
| ◐ | **6. Inventario y caja** — `pages/InventoryPage.tsx`, `pages/CashSessionsPage.tsx` | 3 | Estilos migrados y verificados por pruebas. Falta recorrido administrativo con API en Chrome; caja e inventario POS se prueban por separado. |
| ◐ | **7. BOM, workflows y configuración** — sus tres páginas actuales | 3 | Estilos migrados y verificados por pruebas. Falta recorrido administrativo con API en Chrome. |
| ☐ | **8. Inicio y cierre de auditoría** — `pages/DashboardPage.tsx`, rutas y estilos afectados | 4–7 | Accesos a módulos disponibles, sin métricas ficticias. Ejecutar suite completa, formato y build. Validar móvil, escritorio, foco, contraste y estados con datos ficticios. |

**Puntos de control:** tras 1–3, aprobar el patrón visual; tras 4–6, verificar
los recorridos con API; tras 7–8, entregar la demo aislada y registrar qué
flujos se validaron en navegador.

El primer entorno temporal NEXUS ya no figuraba en Docker al reanudar la
auditoría. Las verificaciones nuevas usan otro entorno aislado con datos
ficticios; no se modifica `nexus-local`.
