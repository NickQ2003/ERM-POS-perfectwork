import type { RouteObject } from 'react-router-dom'
import type { ReactNode } from 'react'
import { lazy, Suspense } from 'react'

import { AppLayout } from '../layouts/AppLayout'
import { ProtectedRoute } from '../auth/auth'
import { adminModules } from './modules'
import { PosPage } from '../pages/PosPage'
import { posAccess } from '../auth/pos-access'

const DashboardPage = lazy(() =>
  import('../pages/DashboardPage').then((module) => ({ default: module.DashboardPage })),
)
const HomePage = lazy(() =>
  import('../pages/HomePage').then((module) => ({ default: module.HomePage })),
)
const LoginPage = lazy(() =>
  import('../pages/LoginPage').then((module) => ({ default: module.LoginPage })),
)
const ModulePage = lazy(() =>
  import('../pages/ModulePage').then((module) => ({ default: module.ModulePage })),
)
const NotFoundPage = lazy(() =>
  import('../pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })),
)
const DraftOrdersPage = lazy(() =>
  import('../pages/DraftOrdersPage').then((module) => ({ default: module.DraftOrdersPage })),
)
const WorkflowTemplatesPage = lazy(() =>
  import('../pages/WorkflowTemplatesPage').then((module) => ({
    default: module.WorkflowTemplatesPage,
  })),
)
const BomPage = lazy(() =>
  import('../pages/BomPage').then((module) => ({ default: module.BomPage })),
)
const CashSessionsPage = lazy(() =>
  import('../pages/CashSessionsPage').then((module) => ({ default: module.CashSessionsPage })),
)
const ConfigurationPage = lazy(() =>
  import('../pages/ConfigurationPage').then((module) => ({ default: module.ConfigurationPage })),
)
const CatalogPage = lazy(() =>
  import('../pages/CatalogPage').then((module) => ({ default: module.CatalogPage })),
)
const CustomersPage = lazy(() =>
  import('../pages/CustomersPage').then((module) => ({ default: module.CustomersPage })),
)
const InventoryPage = lazy(() =>
  import('../pages/InventoryPage').then((module) => ({ default: module.InventoryPage })),
)
const IdentityAdminPage = lazy(() =>
  import('../pages/IdentityAdminPage').then((module) => ({ default: module.IdentityAdminPage })),
)
const PosAdminPage = lazy(() =>
  import('../pages/PosAdminPage').then((module) => ({ default: module.PosAdminPage })),
)

function RouteFallback() {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      Cargando página…
    </div>
  )
}

function routeElement(element: ReactNode) {
  return <Suspense fallback={<RouteFallback />}>{element}</Suspense>
}

/**
 * Árbol de rutas de la consola.
 *
 * La autorización de cada operación sigue siendo responsabilidad del backend.
 */
export const routes: RouteObject[] = [
  { path: '/pos', element: <PosPage access={posAccess} /> },
  {
    path: '/',
    element: routeElement(<HomePage />),
  },
  {
    path: '/login',
    element: routeElement(<LoginPage />),
  },
  {
    path: '/app',
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: routeElement(<DashboardPage />) },
          ...adminModules.map((module) => ({
            path: module.path,
            element: routeElement(
              module.path === 'bom' ? (
                <BomPage />
              ) : module.path === 'pedidos-borrador' ? (
                <DraftOrdersPage />
              ) : module.path === 'workflows' ? (
                <WorkflowTemplatesPage />
              ) : module.path === 'caja' ? (
                <CashSessionsPage />
              ) : module.path === 'configuracion' ? (
                <ConfigurationPage />
              ) : module.path === 'catalogo' ? (
                <CatalogPage />
              ) : module.path === 'clientes' ? (
                <CustomersPage />
              ) : module.path === 'inventario' ? (
                <InventoryPage />
              ) : module.path === 'usuarios-roles' ? (
                <IdentityAdminPage />
              ) : module.path === 'sedes-pos' ? (
                <PosAdminPage />
              ) : (
                <ModulePage module={module} />
              ),
            ),
          })),
          {
            path: 'catalogo/:productId',
            element: routeElement(<CatalogPage />),
          },
        ],
      },
    ],
  },
  {
    path: '*',
    element: routeElement(<NotFoundPage />),
  },
]
