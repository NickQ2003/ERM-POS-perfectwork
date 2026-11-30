import { Link } from 'react-router-dom'

export function HomePage() {
  return (
    <div className="page page--home">
      <header className="home-intro">
        <p className="eyebrow">Fundación · Sprint 1</p>
        <h1>Consola administrativa de PerfectWork y Supercupos</h1>
        <p className="lead">
          Punto de entrada único para operar catálogo, inventario, ventas, caja y producción de dos
          empresas legalmente distintas.
        </p>
        <p className="home-actions">
          <Link className="button button--primary" to="/login">
            Iniciar sesión
          </Link>
        </p>
      </header>

      <section className="panel" aria-labelledby="alcance">
        <h2 id="alcance">Qué existe en esta etapa</h2>
        <ul className="panel__list">
          <li>Aplicación React + TypeScript construida con Vite.</li>
          <li>Shell administrativo con rutas por módulo, preparado para permisos por recurso.</li>
          <li>Páginas de módulo vacías: sin datos de negocio ficticios ni reglas inventadas.</li>
          <li>Pruebas, tipado estricto, lint e imagen Docker reproducible.</li>
        </ul>
      </section>

      <section className="panel" aria-labelledby="reglas">
        <h2 id="reglas">Reglas que no se rompen</h2>
        <ul className="panel__list">
          <li>PerfectWork y Supercupos son empresas separadas, con precios independientes.</li>
          <li>El stock compartido pertenece a la persona natural, no a una empresa.</li>
          <li>La autorización se aplica en el backend; el frontend solo refleja permisos.</li>
        </ul>
      </section>

      <p className="notice">
        La sesión se valida contra la API; la autorización de cada acción permanece en el backend.
      </p>
    </div>
  )
}
