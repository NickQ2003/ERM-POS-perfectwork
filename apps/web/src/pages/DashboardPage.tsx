import { adminModules } from '../app/modules'

export function DashboardPage() {
  return (
    <div className="page">
      <header className="page-header">
        <p className="eyebrow">Panel</p>
        <h1>Panel</h1>
        <p className="lead">
          Punto de entrada del MVP administrativo. Esta pantalla resume el estado técnico de la
          fundación; las cifras de negocio aparecerán cuando la API exponga cada módulo.
        </p>
      </header>

      <section className="panel" aria-labelledby="fundacion">
        <h2 id="fundacion">Fundación frontend</h2>
        <ul className="panel__list">
          <li>React 19 + TypeScript en modo estricto sobre Vite 8.</li>
          <li>Pruebas con Vitest y Testing Library sobre las rutas y el shell.</li>
          <li>Lint con ESLint y formato con Prettier, ambos ejecutables en CI.</li>
          <li>Imagen Docker multietapa servida por nginx sin privilegios.</li>
        </ul>
      </section>

      <section className="panel" aria-labelledby="modulos">
        <h2 id="modulos">Módulos previstos</h2>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Módulo</th>
              <th scope="col">Alcance</th>
              <th scope="col">Sprint</th>
              <th scope="col">Estado</th>
            </tr>
          </thead>
          <tbody>
            {adminModules.map((module) => (
              <tr key={module.path}>
                <th scope="row">{module.title}</th>
                <td>{module.summary}</td>
                <td>{module.plannedIn}</td>
                <td>Estructura de ruta</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
