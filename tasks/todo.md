# Producción

[Plan, metas y pruebas F01–F12](plan.md). Todo pendiente de implementación o verificación. Cada fila exige evidencia en el registro de entrega. Asignar nombre y suplente por rol en P01. Las fases indican dependencias, no semanas.

| ID | Entregable y responsable | Depende de | Cierre verificable |
|---|---|---|---|
| P01 | Dirección + planta: inventario de equipos, red, procesos, datos, picos y reglas | — | Alcance y excepciones firmados; decisión de operación sin red y objetivos de continuidad presupuestados. |
| P02 | QA + producto: matriz Canvas → React → API → datos | P01 | Cada flujo aprobado tiene escenario, responsable y resultado esperado, incluidos salarios o aplazamiento acordado. |
| P03 | Infraestructura: entornos, imágenes, manifiesto, CI y migraciones compatibles | P01 | F01 y F11; entrega bloqueada si selecciona Canvas o falla actualización. |
| P04 | Infraestructura: almacenamiento privado, réplica, copias externas y recuperación | P03 | F08 y F09 con tiempos y pérdida medidos; repetir con datos de P10. |
| P05 | Soporte + infraestructura: tableros, alertas y contingencia de sede | P01, P03 | Ensayo de corte de red y energía, aviso y acuse de suplente registrados. |
| P06 | API: autenticación, autorización, auditoría, claves de operación, consulta de estado y eventos | P02, P03 | F04 y F07 sobre operaciones protegidas; repetir al conectar cada flujo. |
| P07 | Web + API: catálogo, variantes, clientes, precios, archivos y versiones aprobadas | P06, P04 | Dos puestos ven la misma versión; archivo incompleto o ajeno bloqueado. |
| P08 | Web + API: pedidos, inventario, caja, abonos y conciliación POS | P07 | F02, F03 y F06 para venta de stock y caja; sin doble registro administrativo. |
| P09 | Taller + API: rutas, BOM, capacidades, reservas de insumos y colas por producto | P08 | F03 y F04 para planchas y consumo, con sobrantes y pedidos mixtos. |
| P10 | Planta + web: diseño, permisos de etapa, intentos, controles, incidencias, reanudación y entrega | P09 | F05, F07 y F12 completos; conciliación física firmada. |
| P11 | Administración: salario fijo y adelantos si entran en esta salida | P06, P01 | Saldo e historial auditables, acceso restringido y reintento sin doble descuento, o exclusión firmada. |
| P12 | QA + operaciones: campaña de fallos, carga, restauración y dos ensayos de corte | P04, P05, P10, P11 | Informe F01–F12 sobre candidato final, arqueo y conteos exactos; personal entrenado. |
| P13 | Dirección de cambio: promoción gradual, reversión preparada y guardia | P12 | Acta de salida, primer turno conciliado y revisión de siete días completada. |

**Inicio recomendado:** P01; después P02 y P03 en paralelo. Primera demostración técnica: interrumpir una confirmación ya guardada y recuperar su resultado desde otro puesto sin repetir la operación. No habilitar producción real con esa prueba aislada.

---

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
