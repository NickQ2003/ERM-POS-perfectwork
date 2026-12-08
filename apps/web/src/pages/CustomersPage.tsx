import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Customer = { id: string; name: string }
type CustomerPage = { items: Customer[]; total: number; limit: number; offset: number }

const PAGE_SIZE = 50

export function CustomersPage() {
  const { request: authenticatedRequest } = useAuth()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
      if (search) params.set('search', search)
      const page = await request<CustomerPage>(`/customers?${params.toString()}`)
      setCustomers(page.items)
      setTotal(page.total)
      setError('')
    } catch (reason) {
      setCustomers([])
      setTotal(0)
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los clientes.')
    } finally {
      setLoading(false)
    }
  }, [offset, request, search])

  useEffect(() => {
    void Promise.resolve().then(load)
  }, [load])

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setOffset(0)
    setSearch(searchInput.trim())
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request(editingId ? `/customers/${editingId}` : '/customers', {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify({ name: name.trim() }),
      })
      setName('')
      setEditingId(null)
      setMessage(editingId ? 'Cliente actualizado.' : 'Cliente creado.')
      setLoading(true)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el cliente.')
    } finally {
      setBusy(false)
    }
  }

  async function deactivate(customer: Customer) {
    if (
      !window.confirm(
        `¿Dar de baja a ${customer.name}? Esta acción no se puede deshacer desde aquí.`,
      )
    )
      return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request(`/customers/${customer.id}`, { method: 'DELETE' })
      if (customers.length === 1 && offset > 0) setOffset(Math.max(0, offset - PAGE_SIZE))
      setMessage('Cliente dado de baja.')
      setLoading(true)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo dar de baja al cliente.')
    } finally {
      setBusy(false)
    }
  }

  const first = total === 0 ? 0 : offset + 1
  const last = Math.min(offset + customers.length, total)

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Directorio global</p>
        <h1>Clientes</h1>
        <p className="lead">Consulta y administra nombres de clientes.</p>
      </header>
      <div className="notice notice--warning" role="note">
        Este directorio aún no vincula clientes a pedidos ni implica pertenencia a empresas.
      </div>
      {error && (
        <div className="notice notice--error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <section className="panel" aria-labelledby="customer-search-heading">
        <h2 id="customer-search-heading">Buscar clientes</h2>
        <form className="identity-form" onSubmit={submitSearch}>
          <label htmlFor="customer-search">Nombre</label>
          <input
            id="customer-search"
            type="search"
            value={searchInput}
            maxLength={200}
            onChange={(event) => setSearchInput(event.target.value)}
          />
          <button className="button button--primary" type="submit" disabled={loading}>
            Buscar
          </button>
        </form>
        {loading ? (
          <p role="status" aria-busy="true">
            Cargando clientes…
          </p>
        ) : customers.length === 0 ? (
          <p role="status">
            {search
              ? 'No hay clientes que coincidan con la búsqueda.'
              : 'No hay clientes registrados.'}
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Directorio de clientes</caption>
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((customer) => (
                    <tr key={customer.id}>
                      <td>{customer.name}</td>
                      <td>
                        <div className="identity-actions">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setEditingId(customer.id)
                              setName(customer.name)
                              setError('')
                              setMessage('')
                            }}
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deactivate(customer)}
                          >
                            Dar de baja
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="identity-actions" aria-label="Paginación de clientes">
              <span aria-live="polite">
                {first}–{last} de {total} clientes
              </span>
              <button
                type="button"
                disabled={offset === 0 || loading}
                onClick={() => {
                  setLoading(true)
                  setOffset(Math.max(0, offset - PAGE_SIZE))
                }}
              >
                Página anterior
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total || loading}
                onClick={() => {
                  setLoading(true)
                  setOffset(offset + PAGE_SIZE)
                }}
              >
                Página siguiente
              </button>
            </div>
          </>
        )}
      </section>

      <section className="panel" aria-labelledby="customer-form-heading">
        <h2 id="customer-form-heading">{editingId ? 'Editar cliente' : 'Agregar cliente'}</h2>
        <form className="identity-form" onSubmit={(event) => void save(event)}>
          <label htmlFor="customer-name">Nombre</label>
          <input
            id="customer-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={200}
            required
          />
          <div className="identity-actions">
            <button
              className="button button--primary"
              type="submit"
              disabled={busy || !name.trim()}
            >
              {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Crear cliente'}
            </button>
            {editingId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditingId(null)
                  setName('')
                }}
              >
                Cancelar edición
              </button>
            )}
          </div>
        </form>
        <p className="meta">
          Solo se almacena el nombre. No se solicitan datos fiscales ni otros datos personales.
        </p>
      </section>
    </div>
  )
}
