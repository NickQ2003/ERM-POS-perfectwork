import { NavLink, Outlet } from 'react-router-dom'
import { useRef, useState } from 'react'

import { adminModules } from '../app/modules'
import { useAuth } from '../auth/auth-context'

const groups = [
  { label: 'General', paths: [''] },
  { label: 'Comercial', paths: ['catalogo', 'clientes', 'pedidos-borrador'] },
  { label: 'Operaciones', paths: ['inventario', 'caja', 'bom', 'workflows'] },
  { label: 'Administración', paths: ['configuracion', 'usuarios-roles', 'sedes-pos'] },
  { label: 'Acceso rápido', paths: ['pos'] },
]

const icons: Record<string, string> = {
  '': 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
  catalogo: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  clientes:
    'M3 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m10 10v-2a4 4 0 0 0-2-3',
  'pedidos-borrador': 'M6 5H4v16h16V5h-2M8 3h8v5H8zM8 12h8m-8 4h8',
  inventario: 'M3 12h8v9H3zm10 0h8v9h-8zM8 3h8v7H8z',
  caja: 'M3 6h18v14H3zM3 6l14-3v3m4 5h-6v5h6',
  bom: 'M5 3v17m0-12h14M5 14h10M5 20h14',
  workflows: 'M3 3h7v6H3zm11 12h7v6h-7zM6 9v9h8',
  configuracion: 'M3 6h18M3 12h18M3 18h18M8 3v6m8 0v6m-6 0v6',
  'usuarios-roles':
    'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m7-10a4 4 0 1 0 0-8 4 4 0 0 0 0 8m9 2a4 4 0 0 1 3 4v2m-3-16a4 4 0 0 1 0 8',
  'sedes-pos': 'M3 10l3-6h12l3 6M4 10h16v10H4zm6 10v-6h4v6',
  pos: 'M3 10l3-6h12l3 6M4 10h16v10H4zm6 10v-6h4v6',
}

export function AppLayout() {
  const { user, logout, loading, error } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const mainContent = useRef<HTMLElement>(null)

  return (
    <div
      className="app-shell"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && menuOpen) {
          setMenuOpen(false)
          menuButton.current?.focus()
        }
      }}
    >
      <a className="skip-link" href="#contenido">
        Saltar al contenido principal
      </a>
      <header className="app-header">
        <button
          className="app-menu-toggle"
          type="button"
          ref={menuButton}
          aria-controls="app-navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? 'Cerrar menú' : 'Abrir menú'}
        </button>
        <div>
          <p className="app-header__brand">PerfectWork · Supercupos</p>
          <p className="app-header__tagline">Consola administrativa</p>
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
        <nav
          id="app-navigation"
          className="app-nav"
          aria-label="Navegación principal"
          data-open={menuOpen}
        >
          {groups.map(({ label, paths }) => (
            <div className="app-nav__group" key={label}>
              <p className="app-nav__title">{label}</p>
              <ul className="app-nav__list">
                {paths.map((path) => (
                  <li key={path}>
                    <NavLink
                      className="app-nav__link"
                      to={path === 'pos' ? '/pos' : path ? `/app/${path}` : '/app'}
                      end={!path}
                      onClick={() => {
                        if (menuOpen) {
                          setMenuOpen(false)
                          mainContent.current?.focus()
                        }
                      }}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d={icons[path]} />
                      </svg>
                      {path === 'pos'
                        ? 'Punto de venta'
                        : (adminModules.find((module) => module.path === path)?.label ?? 'Inicio')}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <main className="app-main" id="contenido" tabIndex={-1} ref={mainContent}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
