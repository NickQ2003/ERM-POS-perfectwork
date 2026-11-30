import { NavLink, Outlet } from 'react-router-dom'

import { adminModules } from '../app/modules'
import { useAuth } from '../auth/auth-context'

export function AppLayout() {
  const { user, logout, loading, error } = useAuth()
  return (
    <div className="app-shell">
      <a className="skip-link" href="#contenido">
        Saltar al contenido principal
      </a>

      <header className="app-header">
        <div>
          <p className="app-header__brand">AdminGranFormato</p>
          <p className="app-header__tagline">PerfectWork y Supercupos · fundación del Sprint 1</p>
        </div>
        <div className="session-state">
          <span>{user?.email}</span>
          <button type="button" onClick={() => void logout()} disabled={loading}>
            Cerrar sesión
          </button>
          {error && <span role="alert">{error}</span>}
        </div>
      </header>

      <div className="app-body">
        <nav className="app-nav" aria-label="Navegación principal">
          <p className="app-nav__title">Consola</p>
          <ul className="app-nav__list">
            <li>
              <NavLink className="app-nav__link" to="/app" end>
                Panel
              </NavLink>
            </li>
            {adminModules.map((module) => (
              <li key={module.path}>
                <NavLink className="app-nav__link" to={`/app/${module.path}`}>
                  {module.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <main className="app-main" id="contenido">
          <Outlet />
        </main>
      </div>

      <footer className="app-footer">
        <p>
          Sprint 1 · estructura de interfaz y rutas. Los datos de negocio se cargarán desde la API
          REST <code>/api/v1</code> cuando cada módulo esté disponible.
        </p>
      </footer>
    </div>
  )
}
