import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Company = { id: string; name: string }
type Owner = { id: string; display_name: string }
type Location = { id: string; name: string; company_id?: string | null }
type AuditItem = {
  id: string
  entity_type: 'company' | 'natural_person' | 'location'
  entity_id: string
  actor_id: string
  occurred_at: string
}
type AuditPage = { items: AuditItem[]; total: number; limit: number; offset: number }
const AUDIT_PAGE_SIZE = 20
type OperationAuditItem = {
  id: string
  action: string
  actor_id: string
  resource_type: string
  resource_id: string
  company_id: string
  occurred_at: string
}
type OperationAuditPage = {
  items: OperationAuditItem[]
  total: number
  limit: number
  offset: number
}

export function ConfigurationPage() {
  const { request: authenticatedRequest } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [owners, setOwners] = useState<Owner[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [errorForm, setErrorForm] = useState('')

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const loadReferences = useCallback(
    async <T,>(path: string): Promise<T[]> => {
      const pageSize = 100
      const items: T[] = []
      for (let offset = 0; ; offset += pageSize) {
        const page = await request<T[]>(`${path}?limit=${pageSize}&offset=${offset}`)
        items.push(...page)
        if (page.length < pageSize) return items
      }
    },
    [request],
  )

  const refresh = useCallback(async () => {
    try {
      const [companyList, ownerList, locationList] = await Promise.all([
        request<Company[]>('/companies'),
        loadReferences<Owner>('/inventory/owners'),
        loadReferences<Location>('/inventory/locations'),
      ])
      setCompanies(companyList)
      setOwners(ownerList)
      setLocations(locationList)
      setError('')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar la configuración.')
    } finally {
      setLoading(false)
    }
  }, [loadReferences, request])

  const load = useCallback(async () => {
    setLoading(true)
    await refresh()
  }, [refresh])

  useEffect(() => {
    let active = true
    async function initialize() {
      try {
        const [companyList, ownerList, locationList] = await Promise.all([
          request<Company[]>('/companies'),
          loadReferences<Owner>('/inventory/owners'),
          loadReferences<Location>('/inventory/locations'),
        ])
        if (!active) return
        setCompanies(companyList)
        setOwners(ownerList)
        setLocations(locationList)
        setError('')
      } catch (reason) {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudo cargar la configuración.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void initialize()
    return () => {
      active = false
    }
  }, [loadReferences, request])

  async function create(
    event: React.FormEvent<HTMLFormElement>,
    path: string,
    body: object,
    label: string,
  ) {
    event.preventDefault()
    const form = event.currentTarget
    setBusy(true)
    setError('')
    setErrorForm('')
    setMessage('')
    try {
      await request(path, { method: 'POST', body: JSON.stringify(body) })
      form.reset()
      setMessage(`${label} creada.`)
      await load()
    } catch (reason) {
      setErrorForm(form.id)
      setError(
        reason instanceof Error ? reason.message : `No se pudo crear ${label.toLowerCase()}.`,
      )
    } finally {
      setBusy(false)
    }
  }

  function createFromForm(
    event: React.FormEvent<HTMLFormElement>,
    kind: 'company' | 'owner' | 'location',
  ) {
    const form = new FormData(event.currentTarget)
    if (kind === 'company')
      return create(
        event,
        '/companies',
        { name: String(form.get('company-name')).trim() },
        'Empresa',
      )
    if (kind === 'owner')
      return create(
        event,
        '/owners',
        { display_name: String(form.get('owner-name')).trim() },
        'Persona natural',
      )
    const companyId = String(form.get('company_id'))
    return create(
      event,
      '/locations',
      {
        name: String(form.get('location-name')).trim(),
        ...(companyId ? { company_id: companyId } : {}),
      },
      'Ubicación',
    )
  }

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Administración · Propietario global</p>
        <h1>Configuración de entidades</h1>
        <p className="lead">
          Registra empresas, personas naturales titulares del inventario y ubicaciones.
        </p>
      </header>
      {error && (
        <div
          className="notice notice--error"
          role="alert"
          id={errorForm ? `${errorForm}-error` : undefined}
        >
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}

      <div className="configuration-grid">
        <section className="panel">
          <h2>Registrar empresa</h2>
          <p className="meta">
            La empresa representa la entidad legal; no se solicitan datos fiscales.
          </p>
          <form
            id="company-form"
            aria-describedby={errorForm === 'company-form' ? 'company-form-error' : undefined}
            className="identity-form"
            onSubmit={(event) => void createFromForm(event, 'company')}
          >
            <label>
              Nombre de empresa
              <input name="company-name" required minLength={1} maxLength={200} />
            </label>
            <button className="button button--primary" disabled={busy}>
              Crear empresa
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Registrar titular del inventario</h2>
          <p className="meta">
            El titular del inventario es independiente de la empresa y debe ser una persona natural.
          </p>
          <form
            id="owner-form"
            aria-describedby={errorForm === 'owner-form' ? 'owner-form-error' : undefined}
            className="identity-form"
            onSubmit={(event) => void createFromForm(event, 'owner')}
          >
            <label>
              Nombre de persona natural
              <input name="owner-name" required minLength={1} maxLength={200} />
            </label>
            <button className="button button--primary" disabled={busy}>
              Crear persona natural
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>Registrar ubicación</h2>
          <p className="meta">
            La empresa asociada es opcional. No se solicita ni se inventa una dirección.
          </p>
          <form
            id="location-form"
            aria-describedby={errorForm === 'location-form' ? 'location-form-error' : undefined}
            className="identity-form"
            onSubmit={(event) => void createFromForm(event, 'location')}
          >
            <label>
              Nombre de ubicación
              <input name="location-name" required minLength={1} maxLength={200} />
            </label>
            <label>
              Empresa asociada (opcional)
              <select name="company_id" defaultValue="">
                <option value="">Sin empresa asociada</option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="button button--primary" disabled={busy}>
              Crear ubicación
            </button>
          </form>
        </section>
      </div>

      <section className="panel" aria-labelledby="entities-heading">
        <div className="configuration-list-heading">
          <div>
            <h2 id="entities-heading">Entidades registradas</h2>
            <p className="meta">Listado actual; los registros se consultan desde la API.</p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading}>
            Actualizar
          </button>
        </div>
        {loading ? (
          <p role="status" aria-busy="true">
            Cargando entidades…
          </p>
        ) : (
          <div className="configuration-grid configuration-grid--lists">
            <EntityList
              title="Empresas"
              empty="No hay empresas registradas."
              items={companies.map((item) => item.name)}
            />
            <EntityList
              title="Personas naturales titulares"
              empty="No hay titulares registrados."
              items={owners.map((item) => item.display_name)}
            />
            <EntityList
              title="Ubicaciones"
              empty="No hay ubicaciones registradas."
              items={locations.map((item) => item.name)}
            />
          </div>
        )}
      </section>

      <EntityCreationAudit request={request} />
      <OperationAudit request={request} />
    </div>
  )
}

function OperationAudit({
  request,
}: {
  request: <T>(path: string, init?: RequestInit) => Promise<T>
}) {
  const [page, setPage] = useState<OperationAuditPage | null>(null)
  const [offset, setOffset] = useState(0)
  const [action, setAction] = useState('')
  const [companyId, setCompanyId] = useState('')
  const [actorId, setActorId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(
    async (nextOffset = offset) => {
      const params = new URLSearchParams({
        limit: String(AUDIT_PAGE_SIZE),
        offset: String(nextOffset),
      })
      if (action.trim()) params.set('action', action.trim())
      if (companyId.trim()) params.set('company_id', companyId.trim())
      if (actorId.trim()) params.set('actor_id', actorId.trim())
      try {
        const result = await request<OperationAuditPage>(`/audit/operations?${params.toString()}`)
        setPage(result)
        setOffset(nextOffset)
        setError('')
      } catch (reason) {
        setPage(null)
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los eventos.')
      } finally {
        setLoading(false)
      }
    },
    [action, actorId, companyId, offset, request],
  )

  useEffect(() => {
    let active = true
    request<OperationAuditPage>(`/audit/operations?limit=${AUDIT_PAGE_SIZE}&offset=0`)
      .then((result) => {
        if (active) setPage(result)
      })
      .catch((reason: unknown) => {
        if (active) {
          setPage(null)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los eventos.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [request])

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    void load(0)
  }

  return (
    <section className="panel" aria-labelledby="operation-audit-heading">
      <div className="configuration-list-heading">
        <div>
          <h2 id="operation-audit-heading">Eventos de operación</h2>
          <p className="meta">
            Solo incluye operaciones instrumentadas, como borradores de pedidos y eventos de
            sesiones de caja; no representa una auditoría total. Acceso exclusivo para propietario
            global. Se muestran únicamente metadatos definidos por la API, sin inferir ni añadir
            datos personales.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            void load()
          }}
          disabled={loading}
        >
          Actualizar eventos
        </button>
      </div>
      <form className="identity-form" onSubmit={applyFilters}>
        <label>
          Acción
          <input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            maxLength={50}
          />
        </label>
        <label>
          ID de empresa
          <input value={companyId} onChange={(event) => setCompanyId(event.target.value)} />
        </label>
        <label>
          ID de actor
          <input value={actorId} onChange={(event) => setActorId(event.target.value)} />
        </label>
        <button className="button button--primary" type="submit" disabled={loading}>
          Aplicar filtros de operación
        </button>
      </form>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" aria-busy="true">
          Cargando eventos de operación…
        </p>
      ) : page && page.items.length === 0 ? (
        <p role="status">No hay eventos que coincidan con estos filtros.</p>
      ) : page ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Acción</th>
                  <th>Tipo de recurso</th>
                  <th>ID de recurso</th>
                  <th>ID de empresa</th>
                  <th>ID de actor</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.occurred_at).toLocaleString()}</td>
                    <td>{item.action}</td>
                    <td>{item.resource_type}</td>
                    <td>{item.resource_id}</td>
                    <td>{item.company_id}</td>
                    <td>{item.actor_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="configuration-list-heading">
            <p className="meta">
              {page.total === 0 ? 0 : offset + 1}–{Math.min(offset + page.items.length, page.total)}{' '}
              de {page.total}
            </p>
            <div>
              <button
                type="button"
                onClick={() => void load(Math.max(0, offset - page.limit))}
                disabled={loading || offset === 0}
              >
                Anterior
              </button>{' '}
              <button
                type="button"
                aria-label="Siguiente página de eventos"
                onClick={() => void load(offset + page.limit)}
                disabled={loading || offset + page.limit >= page.total}
              >
                Siguiente
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}

function EntityCreationAudit({
  request,
}: {
  request: <T>(path: string, init?: RequestInit) => Promise<T>
}) {
  const [page, setPage] = useState<AuditPage | null>(null)
  const [offset, setOffset] = useState(0)
  const [entityType, setEntityType] = useState('')
  const [entityId, setEntityId] = useState('')
  const [actorId, setActorId] = useState('')
  const [after, setAfter] = useState('')
  const [before, setBefore] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(
    async (nextOffset = offset) => {
      const params = new URLSearchParams({
        limit: String(AUDIT_PAGE_SIZE),
        offset: String(nextOffset),
      })
      if (entityType) params.set('entity_type', entityType)
      if (entityId.trim()) params.set('entity_id', entityId.trim())
      if (actorId.trim()) params.set('actor_id', actorId.trim())
      if (after) params.set('occurred_after', new Date(after).toISOString())
      if (before) params.set('occurred_before', new Date(before).toISOString())
      try {
        const result = await request<AuditPage>(`/entities/audit?${params.toString()}`)
        setPage(result)
        setOffset(nextOffset)
      } catch (reason) {
        setPage(null)
        setError(reason instanceof Error ? reason.message : 'No se pudo cargar la auditoría.')
      } finally {
        setLoading(false)
      }
    },
    [actorId, after, before, entityId, entityType, offset, request],
  )

  useEffect(() => {
    let active = true
    request<AuditPage>(`/entities/audit?limit=${AUDIT_PAGE_SIZE}&offset=0`)
      .then((result) => {
        if (active) setPage(result)
      })
      .catch((reason: unknown) => {
        if (active) {
          setPage(null)
          setError(reason instanceof Error ? reason.message : 'No se pudo cargar la auditoría.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [request])

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setLoading(true)
    setError('')
    void load(0)
  }

  return (
    <section className="panel" aria-labelledby="entity-audit-heading">
      <div className="configuration-list-heading">
        <div>
          <h2 id="entity-audit-heading">Auditoría de altas</h2>
          <p className="meta">
            Solo registra altas de empresas, personas naturales titulares y ubicaciones. No es una
            auditoría global de cambios. Acceso exclusivo para propietario global.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true)
            setError('')
            void load()
          }}
          disabled={loading}
        >
          Actualizar
        </button>
      </div>
      <form className="identity-form" onSubmit={applyFilters}>
        <label>
          Tipo de entidad
          <select value={entityType} onChange={(event) => setEntityType(event.target.value)}>
            <option value="">Todos</option>
            <option value="company">Empresa</option>
            <option value="natural_person">Persona natural titular</option>
            <option value="location">Ubicación</option>
          </select>
        </label>
        <label>
          ID de entidad
          <input value={entityId} onChange={(event) => setEntityId(event.target.value)} />
        </label>
        <label>
          ID de actor
          <input value={actorId} onChange={(event) => setActorId(event.target.value)} />
        </label>
        <label>
          Desde
          <input
            type="datetime-local"
            value={after}
            onChange={(event) => setAfter(event.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            type="datetime-local"
            value={before}
            onChange={(event) => setBefore(event.target.value)}
          />
        </label>
        <button className="button button--primary" type="submit" disabled={loading}>
          Aplicar filtros
        </button>
      </form>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" aria-busy="true">
          Cargando auditoría…
        </p>
      ) : page && page.items.length === 0 ? (
        <p role="status">No hay altas que coincidan con estos filtros.</p>
      ) : page ? (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Tipo</th>
                  <th>ID entidad</th>
                  <th>ID actor</th>
                </tr>
              </thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td>{new Date(item.occurred_at).toLocaleString()}</td>
                    <td>{auditTypeLabel(item.entity_type)}</td>
                    <td>{item.entity_id}</td>
                    <td>{item.actor_id}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="configuration-list-heading">
            <p className="meta">
              {page.total === 0 ? 0 : offset + 1}–{Math.min(offset + page.items.length, page.total)}{' '}
              de {page.total}
            </p>
            <div>
              <button
                type="button"
                onClick={() => void load(Math.max(0, offset - page.limit))}
                disabled={loading || offset === 0}
              >
                Anterior
              </button>{' '}
              <button
                type="button"
                onClick={() => void load(offset + page.limit)}
                disabled={loading || offset + page.limit >= page.total}
              >
                Siguiente
              </button>
            </div>
          </div>
        </>
      ) : null}
    </section>
  )
}

function auditTypeLabel(type: AuditItem['entity_type']) {
  if (type === 'company') return 'Empresa'
  if (type === 'natural_person') return 'Persona natural titular'
  return 'Ubicación'
}

function EntityList({ title, empty, items }: { title: string; empty: string; items: string[] }) {
  return (
    <section>
      <h3>{title}</h3>
      {items.length ? (
        <ul className="configuration-list">
          {items.map((item, index) => (
            <li key={`${item}-${index}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
    </section>
  )
}
