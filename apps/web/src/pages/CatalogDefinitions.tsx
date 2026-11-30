import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'

type Kind = 'categories' | 'attributes'
type Definition = { id: string; name: string; description: string | null; is_active: boolean }
type DefinitionPage = { data: Definition[]; page: number; page_size: number; total: number }

const kinds: { key: Kind; title: string; singular: string }[] = [
  { key: 'categories', title: 'Categorías', singular: 'categoría' },
  { key: 'attributes', title: 'Definiciones de atributos', singular: 'atributo' },
]

export function CatalogDefinitions() {
  const { request: authenticatedRequest } = useAuth()
  const [pages, setPages] = useState<Record<Kind, DefinitionPage>>({
    categories: { data: [], page: 1, page_size: 20, total: 0 },
    attributes: { data: [], page: 1, page_size: 20, total: 0 },
  })
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const load = useCallback(
    async (kind: Kind, page: number) => {
      setBusy(true)
      try {
        const result = await request<DefinitionPage>(`/catalog/${kind}?page=${page}&page_size=20`)
        setPages((current) => ({ ...current, [kind]: result }))
        setError('')
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'No se pudo cargar la definición.')
      } finally {
        setBusy(false)
      }
    },
    [request],
  )

  useEffect(() => {
    let active = true
    for (const kind of ['categories', 'attributes'] as const) {
      void request<DefinitionPage>(`/catalog/${kind}?page=1&page_size=20`)
        .then((result) => {
          if (active)
            setPages((current) => ({
              ...current,
              [kind]: {
                data: Array.isArray(result.data) ? result.data : [],
                page: result.page || 1,
                page_size: result.page_size || 20,
                total: result.total || 0,
              },
            }))
        })
        .catch((reason) => {
          if (active)
            setError(reason instanceof Error ? reason.message : 'No se pudo cargar la definición.')
        })
    }
    return () => {
      active = false
    }
  }, [request])

  async function save(event: React.FormEvent<HTMLFormElement>, kind: Kind, item?: Definition) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const body = item
      ? {
          name: String(data.get('name')),
          description: String(data.get('description') || '') || null,
        }
      : {
          name: String(data.get('name')),
          description: String(data.get('description') || '') || null,
        }
    try {
      await request(`/catalog/${kind}${item ? `/${item.id}` : ''}`, {
        method: item ? 'PATCH' : 'POST',
        body: JSON.stringify(body),
      })
      if (!item) form.reset()
      setMessage(`${item ? 'Definición actualizada' : 'Definición creada'}.`)
      await load(kind, item ? pages[kind].page : 1)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar la definición.')
    }
  }

  async function remove(kind: Kind, item: Definition, singular: string) {
    if (!window.confirm(`¿Eliminar lógicamente la ${singular} «${item.name}»?`)) return
    try {
      await request(`/catalog/${kind}/${item.id}`, { method: 'DELETE' })
      setMessage(`${singular[0].toUpperCase()}${singular.slice(1)} eliminada lógicamente.`)
      const page =
        pages[kind].data.length === 1 && pages[kind].page > 1
          ? pages[kind].page - 1
          : pages[kind].page
      await load(kind, page)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : `No se pudo eliminar la ${singular}.`)
    }
  }

  return (
    <section className="panel" aria-labelledby="catalog-definitions-title">
      <h2 id="catalog-definitions-title">Categorías y atributos</h2>
      <p>Definiciones globales del catálogo. No asigna categorías ni valores a productos.</p>
      {error && (
        <p className="notice notice--error" role="status">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {kinds.map(({ key, title, singular }) => {
        const result = pages[key]
        return (
          <section key={key} aria-labelledby={`${key}-title`}>
            <h3 id={`${key}-title`}>{title}</h3>
            <form className="identity-form" onSubmit={(event) => void save(event, key)}>
              <label>
                Nombre de {singular}
                <input name="name" required minLength={1} maxLength={200} />
              </label>
              <label>
                Descripción
                <input name="description" />
              </label>
              <button className="button button--primary" type="submit">
                Crear {singular}
              </button>
            </form>
            {busy ? (
              <p role="status">Cargando {title.toLowerCase()}…</p>
            ) : result.data.length === 0 ? (
              <p>No hay {title.toLowerCase()} en esta página.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Nombre</th>
                      <th>Descripción</th>
                      <th>Estado</th>
                      <th>Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.map((item) => (
                      <tr key={item.id}>
                        <th scope="row">{item.name}</th>
                        <td>{item.description || '—'}</td>
                        <td>{item.is_active ? 'Activo' : 'Inactivo'}</td>
                        <td>
                          <form
                            className="identity-actions"
                            onSubmit={(event) => void save(event, key, item)}
                          >
                            <label>
                              Nombre
                              <input
                                aria-label={`Nombre de ${item.name}`}
                                name="name"
                                required
                                minLength={1}
                                maxLength={200}
                                defaultValue={item.name}
                              />
                            </label>
                            <label>
                              Descripción
                              <input
                                aria-label={`Descripción de ${item.name}`}
                                name="description"
                                defaultValue={item.description || ''}
                              />
                            </label>
                            <button type="submit">Guardar</button>
                            <button type="button" onClick={() => void remove(key, item, singular)}>
                              Eliminar
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="meta">
              {result.total} · Página {result.page}
            </p>
            <div className="identity-actions">
              <button
                type="button"
                disabled={result.page <= 1 || busy}
                onClick={() => void load(key, result.page - 1)}
              >
                Anterior
              </button>
              <button
                type="button"
                disabled={result.page * result.page_size >= result.total || busy}
                onClick={() => void load(key, result.page + 1)}
              >
                Siguiente
              </button>
            </div>
          </section>
        )
      })}
    </section>
  )
}
