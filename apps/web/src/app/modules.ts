export type AdminModule = {
  /** Segmento de ruta dentro del shell administrativo. */
  path: string
  /** Etiqueta corta para la navegación. */
  label: string
  /** Título de la página del módulo. */
  title: string
  /** Descripción funcional del módulo, sin reglas de negocio inventadas. */
  summary: string
  /** Sprint del plan de trabajo donde se implementa la funcionalidad real. */
  plannedIn: string
}

/**
 * Módulos previstos en la consola. Sprint 1 solo crea la estructura de rutas:
 * las pantallas quedan vacías hasta que exista el endpoint correspondiente del backend.
 */
export const adminModules: AdminModule[] = [
  {
    path: 'clientes',
    label: 'Clientes',
    title: 'Clientes',
    summary: 'Directorio global de clientes, independiente de pedidos y empresas.',
    plannedIn: 'Disponible',
  },
  {
    path: 'bom',
    label: 'Recetas BOM',
    title: 'Recetas BOM',
    summary:
      'Versiones inmutables de recetas y simulación teórica de requerimientos, sin inventario, reservas, consumo ni merma.',
    plannedIn: 'Disponible',
  },
  {
    path: 'catalogo',
    label: 'Catálogo',
    title: 'Catálogo de productos',
    summary: 'Artículos, precios por canal y empresas, y datos de fabricación bajo pedido.',
    plannedIn: 'Sprint 2',
  },
  {
    path: 'inventario',
    label: 'Inventario',
    title: 'Inventario',
    summary: 'Existencias de las empresas y del stock compartido propiedad de la persona natural.',
    plannedIn: 'Sprint 2',
  },
  {
    path: 'ventas',
    label: 'Ventas (POS)',
    title: 'Ventas',
    summary:
      'Punto de venta físico: ventas desde stock, producción bajo pedido y saldos pendientes.',
    plannedIn: 'Sprint 3',
  },
  {
    path: 'pedidos-borrador',
    label: 'Pedidos · borrador',
    title: 'Borradores de pedidos',
    summary: 'Crear y consultar pedidos en estado borrador.',
    plannedIn: 'Disponible',
  },
  {
    path: 'workflows',
    label: 'Plantillas workflow',
    title: 'Plantillas workflow',
    summary: 'Crear y consultar definiciones de workflow inmutables, sin ejecución ni activación.',
    plannedIn: 'Disponible',
  },
  {
    path: 'caja',
    label: 'Sesiones de caja',
    title: 'Sesiones de caja',
    summary: 'Apertura y cierre declarativos; no incluye pagos ni conciliación.',
    plannedIn: 'Experimental',
  },
  {
    path: 'produccion',
    label: 'Producción',
    title: 'Producción',
    summary: 'Órdenes de fabricación de la planta, con estados auditados y fecha automática.',
    plannedIn: 'Sprint 4',
  },
  {
    path: 'consumo',
    label: 'Consumo de materiales',
    title: 'Consumo de materiales',
    summary: 'Recetas configuradas, reservas y movimientos de material auditables.',
    plannedIn: 'Sprint 4',
  },
  {
    path: 'nomina',
    label: 'Nómina',
    title: 'Nómina',
    summary: 'Registro de operarios y liquidaciones. Fuera del MVP administrativo inicial.',
    plannedIn: 'Sprint 5',
  },
  {
    path: 'configuracion',
    label: 'Configuración',
    title: 'Configuración',
    summary: 'Empresas, sedes, usuarios, roles y permisos delegables por el administrador global.',
    plannedIn: 'Sprint 2',
  },
  {
    path: 'usuarios-roles',
    label: 'Usuarios y roles',
    title: 'Usuarios y roles',
    summary: 'Administración de cuentas, roles y permisos.',
    plannedIn: 'Disponible',
  },
  {
    path: 'sedes-pos',
    label: 'Sedes POS',
    title: 'Administración POS',
    summary: 'Sedes, asignaciones de acceso y alcance de inventario POS.',
    plannedIn: 'Disponible',
  },
]
