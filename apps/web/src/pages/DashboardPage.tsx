import { Link } from 'react-router-dom'

const shortcuts = [
  ['catalogo', 'Catálogo', 'Productos, variantes, precios e imágenes.'],
  ['pedidos-borrador', 'Pedidos en borrador', 'Crea y consulta pedidos sin confirmar ventas.'],
  ['inventario', 'Inventario', 'Consulta existencias, movimientos y reservas.'],
  ['caja', 'Sesiones de caja', 'Consulta aperturas y cierres declarados.'],
]

export function DashboardPage() {
  return (
    <div className="page">
      <header className="page-header">
        <h1>Panel</h1>
        <p className="lead">Administración de PerfectWork y Supercupos.</p>
      </header>
      <section className="panel" aria-labelledby="shortcuts-heading">
        <h2 id="shortcuts-heading">Accesos directos</h2>
        <ul className="app-shortcuts">
          {shortcuts.map(([path, title, description]) => (
            <li key={path}>
              <Link to={`/app/${path}`}>{title}</Link>
              <p className="meta">{description}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
