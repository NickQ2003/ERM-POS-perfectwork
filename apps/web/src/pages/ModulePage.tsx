import type { AdminModule } from '../app/modules'
import { IdentityAdminPage } from './IdentityAdminPage'
import { CatalogPage } from './CatalogPage'
import { InventoryPage } from './InventoryPage'

type ModulePageProps = {
  module: AdminModule
}

export function ModulePage({ module }: ModulePageProps) {
  if (module.path === 'configuracion') return <IdentityAdminPage />
  if (module.path === 'catalogo') return <CatalogPage />
  if (module.path === 'inventario') return <InventoryPage />
  return (
    <div className="page">
      <header className="page-header">
        <p className="eyebrow">Módulo</p>
        <h1>{module.title}</h1>
        <p className="lead">{module.summary}</p>
      </header>

      <section className="panel" aria-labelledby={`estado-${module.path}`}>
        <h2 id={`estado-${module.path}`}>Estado</h2>
        <p className="status">
          Interfaz vacía: esta pantalla existe para fijar la ruta y el contrato visual, y se
          completará cuando el backend exponga el módulo.
        </p>
        <p className="meta">
          Implementación prevista: <span>{module.plannedIn}</span>
        </p>
      </section>
    </div>
  )
}
