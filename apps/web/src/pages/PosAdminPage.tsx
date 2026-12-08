import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Site = { id: string; name: string; company: Company; is_active: boolean }
type Assignment = {
  id: string
  user_id: string
  email: string
  site_id: string
  profile: string
  is_active: boolean
}
type Company = { id: string; name: string }
type User = { id: string; email: string }
type Owner = { id: string; display_name: string }
type Location = { id: string; name: string }
type StockScope = { site_id: string; owner_party_id: string | null; location_id: string | null }

export function PosAdminPage() {
  const { request: authRequest } = useAuth()
  const [sites, setSites] = useState<Site[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [users, setUsers] = useState<User[]>([])
  const [owners, setOwners] = useState<Owner[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [selected, setSelected] = useState('')
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [scope, setScope] = useState<StockScope | null>(null)
  const [detailsSite, setDetailsSite] = useState('')
  const detailRequest = useRef<AbortController | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const request = useCallback(
    <T,>(path: string, init?: RequestInit) => authRequest<T>(path, init),
    [authRequest],
  )

  const loadSites = useCallback(async () => {
    setLoading(true)
    try {
      const [siteList, companyList, userList, ownerList, locationList] = await Promise.all([
        request<Site[]>('/pos/admin/sites'),
        request<Company[]>('/companies'),
        request<User[]>('/users'),
        request<Owner[]>('/inventory/owners'),
        request<Location[]>('/inventory/locations'),
      ])
      setSites(siteList)
      setCompanies(companyList)
      setUsers(userList)
      setOwners(ownerList)
      setLocations(locationList)
      setError('')
      setSelected((current) =>
        siteList.some((site) => site.id === current)
          ? current
          : (siteList.find((site) => site.is_active)?.id ?? ''),
      )
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las sedes POS.')
    } finally {
      setLoading(false)
    }
  }, [request])

  const loadDetails = useCallback(
    async (siteId: string) => {
      detailRequest.current?.abort()
      const controller = new AbortController()
      detailRequest.current = controller
      if (!siteId) return
      try {
        const id = encodeURIComponent(siteId)
        const [assignmentList, stockScope] = await Promise.all([
          request<Assignment[]>(`/pos/sites/${id}/assignments`, { signal: controller.signal }),
          request<StockScope>(`/pos/inventory/sites/${id}/stock-scope`, {
            signal: controller.signal,
          }),
        ])
        if (controller.signal.aborted) return
        setAssignments(assignmentList)
        setScope(stockScope)
        setDetailsSite(siteId)
        setError('')
      } catch (reason) {
        if (controller.signal.aborted) return
        setDetailsSite('')
        setError(
          reason instanceof Error ? reason.message : 'No se pudieron consultar los detalles.',
        )
      }
    },
    [request],
  )

  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadSites()
    })
    return () => {
      active = false
    }
  }, [loadSites])
  useEffect(() => {
    let active = true
    queueMicrotask(() => {
      if (active) void loadDetails(selected)
    })
    return () => {
      active = false
      detailRequest.current?.abort()
    }
  }, [loadDetails, selected])

  async function mutate(path: string, init: RequestInit, success: string, refresh = true) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request(path, init)
      setMessage(success)
      if (refresh) await loadSites()
      if (selected) await loadDetails(selected)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo completar la operación.')
    } finally {
      setBusy(false)
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>, kind: 'site' | 'assignment' | 'scope') {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (kind === 'site')
      return void mutate(
        '/pos/sites',
        {
          method: 'POST',
          body: JSON.stringify({
            name: String(data.get('site-name')).trim(),
            company_id: data.get('company_id'),
          }),
        },
        'Sede POS creada.',
      )
    if (kind === 'assignment' && selected)
      return void mutate(
        `/pos/sites/${encodeURIComponent(selected)}/assignments`,
        {
          method: 'POST',
          body: JSON.stringify({ user_id: data.get('user_id'), profile: data.get('profile') }),
        },
        'Asignación creada.',
        false,
      )
    if (kind === 'scope' && selected)
      return void mutate(
        `/pos/inventory/sites/${encodeURIComponent(selected)}/stock-scope`,
        {
          method: 'PUT',
          body: JSON.stringify({
            owner_party_id: data.get('owner_party_id'),
            location_id: data.get('location_id'),
          }),
        },
        'Alcance de inventario guardado.',
        false,
      )
  }

  const activeSite = sites.find((site) => site.id === selected)
  const detailsReady = Boolean(activeSite && detailsSite === selected)
  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Administración · Punto de venta</p>
        <h1>Sedes POS</h1>
        <p className="lead">
          Administra sedes, accesos de operadores y el alcance explícito del stock.
        </p>
      </header>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => void loadSites()}>
            Reintentar
          </button>
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <section className="panel">
        <h2>Crear sede</h2>
        <form className="identity-form" onSubmit={(event) => submit(event, 'site')}>
          <label>
            Nombre de sede
            <input name="site-name" required maxLength={200} />
          </label>
          <label>
            Empresa
            <select name="company_id" required defaultValue="">
              <option value="" disabled>
                Seleccionar…
              </option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button button--primary"
            disabled={busy || loading || companies.length === 0}
          >
            Crear sede
          </button>
        </form>
      </section>
      <section className="panel">
        <div className="configuration-list-heading">
          <h2>Sedes registradas</h2>
          <button type="button" onClick={() => void loadSites()} disabled={loading}>
            Actualizar
          </button>
        </div>
        {loading ? (
          <p role="status" aria-busy="true">
            Cargando sedes…
          </p>
        ) : sites.length === 0 ? (
          <p>No hay sedes POS registradas.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Sede</th>
                  <th scope="col">Empresa</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {sites.map((site) => (
                  <tr key={site.id}>
                    <th scope="row">{site.name}</th>
                    <td>{site.company.name}</td>
                    <td>{site.is_active ? 'Activa' : 'Deshabilitada'}</td>
                    <td>
                      <button type="button" disabled={busy} onClick={() => setSelected(site.id)}>
                        Administrar
                      </button>{' '}
                      <button
                        type="button"
                        disabled={!site.is_active || busy}
                        onClick={() => {
                          if (
                            window.confirm(
                              `¿Deshabilitar ${site.name} y cerrar las sesiones POS de esa sede?`,
                            )
                          )
                            void mutate(
                              `/pos/sites/${encodeURIComponent(site.id)}`,
                              { method: 'DELETE' },
                              'Sede deshabilitada.',
                            )
                        }}
                      >
                        Deshabilitar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {activeSite && !detailsReady && !error && <p role="status">Consultando sede…</p>}
      {activeSite && detailsReady && (
        <>
          <section className="panel">
            <h2>Asignaciones · {activeSite.name}</h2>
            <form className="identity-form" onSubmit={(event) => submit(event, 'assignment')}>
              <label>
                Usuario
                <select name="user_id" required defaultValue="">
                  <option value="" disabled>
                    Seleccionar…
                  </option>
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.email}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Perfil
                <select name="profile" required defaultValue="cajero">
                  <option value="cajero">Cajero</option>
                  <option value="supervisor">Supervisor</option>
                </select>
              </label>
              <button
                className="button button--primary"
                disabled={busy || !activeSite.is_active || users.length === 0}
              >
                Asignar usuario
              </button>
            </form>
            {assignments.length === 0 ? (
              <p>No hay asignaciones para esta sede.</p>
            ) : (
              <ul>
                {assignments.map((assignment) => (
                  <li key={assignment.id}>
                    {assignment.email} — {assignment.profile} —{' '}
                    {assignment.is_active ? 'Activa' : 'Revocada'}{' '}
                    {assignment.is_active && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void mutate(
                            `/pos/sites/${encodeURIComponent(selected)}/assignments/${encodeURIComponent(assignment.id)}`,
                            { method: 'DELETE' },
                            'Asignación revocada.',
                            false,
                          )
                        }
                      >
                        Revocar
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel">
            <h2>Alcance de inventario · {activeSite.name}</h2>
            {scope?.owner_party_id && scope.location_id ? (
              <p>
                Configurado:{' '}
                {owners.find((owner) => owner.id === scope.owner_party_id)?.display_name ??
                  scope.owner_party_id}{' '}
                ·{' '}
                {locations.find((location) => location.id === scope.location_id)?.name ??
                  scope.location_id}
              </p>
            ) : (
              <p role="status">Esta sede aún no tiene alcance de inventario configurado.</p>
            )}
            <form
              key={`${selected}:${scope?.owner_party_id ?? ''}:${scope?.location_id ?? ''}`}
              className="identity-form"
              onSubmit={(event) => submit(event, 'scope')}
            >
              <label>
                Titular natural
                <select name="owner_party_id" required defaultValue={scope?.owner_party_id ?? ''}>
                  <option value="" disabled>
                    Seleccionar…
                  </option>
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.display_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ubicación
                <select name="location_id" required defaultValue={scope?.location_id ?? ''}>
                  <option value="" disabled>
                    Seleccionar…
                  </option>
                  {locations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="button button--primary"
                disabled={
                  busy || !activeSite.is_active || owners.length === 0 || locations.length === 0
                }
              >
                Guardar alcance
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  )
}
