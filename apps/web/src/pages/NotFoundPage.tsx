import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="page page--centered">
      <p className="eyebrow">Error 404</p>
      <h1>Página no encontrada</h1>
      <p className="lead">La ruta solicitada no existe en la consola administrativa.</p>
      <p className="home-actions">
        <Link className="button button--primary" to="/app">
          Volver al panel
        </Link>
      </p>
    </div>
  )
}
