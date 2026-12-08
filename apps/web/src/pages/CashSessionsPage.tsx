import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Company = { id: string; name: string }
type CashSession = {
  id: string
  company_id: string
  status: 'open' | 'closed'
  opening_amount: string
  opened_at: string
  opened_by: string
  closing_amount: string | null
  closed_at: string | null
  closed_by: string | null
}
type CashSessionPage = { items: CashSession[]; total: number; limit: number; offset: number }

const PAGE_SIZE = 50

export function CashSessionsPage() {
  const { request: authenticatedRequest } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [companyId, setCompanyId] = useState('')
  const [sessions, setSessions] = useState<CashSession[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [offset, setOffset] = useState(0)
  const [total, setTotal] = useState(0)
  const [loadingCompanies, setLoadingCompanies] = useState(true)
  const [loadingSessions, setLoadingSessions] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const pendingMutations = useRef(new Map<string, { body: string; key: string }>())
  const mutationInFlight = useRef(false)

  function idempotencyKey(operation: string, body: string) {
    const pending = pendingMutations.current.get(operation)
    if (pending?.body === body) return pending.key
    const key = crypto.randomUUID()
    pendingMutations.current.set(operation, { body, key })
    return key
  }

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const loadSessions = useCallback(
    async (selectedCompanyId: string, pageOffset: number) => {
      const params = new URLSearchParams({
        company_id: selectedCompanyId,
        limit: String(PAGE_SIZE),
        offset: String(pageOffset),
      })
      return request<CashSessionPage>(`/cash/sessions?${params.toString()}`)
    },
    [request],
  )

  useEffect(() => {
    let active = true
    void request<Company[]>('/companies')
      .then((result) => {
        if (active) setCompanies(result)
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las empresas.')
      })
      .finally(() => {
        if (active) setLoadingCompanies(false)
      })
    return () => {
      active = false
    }
  }, [request])

  useEffect(() => {
    let active = true
    if (!companyId) {
      return () => {
        active = false
      }
    }

    void loadSessions(companyId, offset)
      .then((page) => {
        if (active) {
          setSessions(page.items)
          setTotal(page.total)
          setSelectedId((current) =>
            page.items.some((session) => session.id === current) ? current : '',
          )
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setSessions([])
          setTotal(0)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las sesiones.')
        }
      })
      .finally(() => {
        if (active) setLoadingSessions(false)
      })
    return () => {
      active = false
    }
  }, [companyId, loadSessions, offset])

  async function open(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId || mutationInFlight.current) return
    const form = new FormData(event.currentTarget)
    const body = JSON.stringify({
      company_id: companyId,
      opening_amount: String(form.get('opening_amount')),
    })
    const operation = `open:${companyId}`
    const key = idempotencyKey(operation, body)
    mutationInFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await request<CashSession>('/cash/sessions', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key },
      })
      pendingMutations.current.delete(operation)
      setOffset(0)
      const page = await loadSessions(companyId, 0)
      setSessions(page.items)
      setTotal(page.total)
      setSelectedId(page.items.find((session) => session.status === 'open')?.id ?? '')
      setMessage('Apertura declarada.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo abrir la sesión.')
    } finally {
      mutationInFlight.current = false
      setBusy(false)
    }
  }

  async function close(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const session = sessions.find((item) => item.id === selectedId)
    if (!session || session.status !== 'open' || mutationInFlight.current) return
    const form = new FormData(event.currentTarget)
    const body = JSON.stringify({ closing_amount: String(form.get('closing_amount')) })
    const operation = `close:${session.id}`
    const key = idempotencyKey(operation, body)
    mutationInFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const closed = await request<CashSession>(`/cash/sessions/${session.id}/close`, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': key },
      })
      pendingMutations.current.delete(operation)
      setSessions((current) => current.map((item) => (item.id === closed.id ? closed : item)))
      setMessage('Cierre declarado.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cerrar la sesión.')
    } finally {
      mutationInFlight.current = false
      setBusy(false)
    }
  }

  const selectedSession = sessions.find((session) => session.id === selectedId) ?? null
  const firstItem = total === 0 ? 0 : offset + 1
  const lastItem = Math.min(offset + sessions.length, total)

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Operación experimental</p>
        <h1>Sesiones de caja</h1>
        <p className="lead">Registro declarativo de apertura y cierre por empresa.</p>
      </header>
      <div className="notice notice--warning" role="note">
        <strong>Prototipo: no usar para operación real.</strong> La regla de una única sesión
        abierta por empresa es un supuesto pendiente de aprobación. Esta pantalla no registra pagos,
        movimientos monetarios ni conciliación.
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

      <section className="panel" aria-labelledby="cash-list-heading">
        <h2 id="cash-list-heading">Historial de sesiones</h2>
        <label>
          Empresa
          <select
            value={companyId}
            onChange={(event) => {
              const nextCompanyId = event.target.value
              setCompanyId(nextCompanyId)
              setOffset(0)
              setSelectedId('')
              setError('')
              setLoadingSessions(Boolean(nextCompanyId))
              if (!nextCompanyId) {
                setSessions([])
                setTotal(0)
                setLoadingSessions(false)
              }
            }}
            required
          >
            <option value="">{loadingCompanies ? 'Cargando empresas…' : 'Seleccionar…'}</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </label>
        {loadingSessions ? (
          <p role="status" aria-busy="true">
            Cargando sesiones…
          </p>
        ) : companyId ? (
          sessions.length === 0 ? (
            <p role="status">No hay sesiones registradas para esta empresa.</p>
          ) : (
            <>
              <ul className="identity-list" aria-label="Sesiones de caja">
                {sessions.map((session) => (
                  <li key={session.id}>
                    <button
                      type="button"
                      className="button"
                      aria-pressed={selectedId === session.id}
                      onClick={() => setSelectedId(session.id)}
                    >
                      Sesión {session.id} — {session.status === 'open' ? 'Abierta' : 'Cerrada'} —{' '}
                      {session.opened_at}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="identity-actions" aria-label="Paginación de sesiones">
                <span>
                  {firstItem}–{lastItem} de {total} sesiones
                </span>
                <button
                  className="button"
                  type="button"
                  disabled={offset === 0 || loadingSessions}
                  onClick={() => {
                    setError('')
                    setLoadingSessions(true)
                    setOffset(Math.max(0, offset - PAGE_SIZE))
                  }}
                >
                  Página anterior
                </button>
                <button
                  className="button"
                  type="button"
                  disabled={offset + PAGE_SIZE >= total || loadingSessions}
                  onClick={() => {
                    setError('')
                    setLoadingSessions(true)
                    setOffset(offset + PAGE_SIZE)
                  }}
                >
                  Página siguiente
                </button>
              </div>
            </>
          )
        ) : (
          <p className="meta">Selecciona una empresa para consultar sus sesiones.</p>
        )}
      </section>

      {selectedSession && (
        <section className="panel" aria-labelledby="cash-session-heading">
          <h2 id="cash-session-heading">
            Sesión {selectedSession.status === 'open' ? 'abierta' : 'cerrada'}
          </h2>
          <dl className="inventory-values">
            <div>
              <dt>Empresa</dt>
              <dd>
                {companies.find((company) => company.id === selectedSession.company_id)?.name ??
                  selectedSession.company_id}
              </dd>
            </div>
            <div>
              <dt>Fondo declarado</dt>
              <dd>{selectedSession.opening_amount}</dd>
            </div>
            <div>
              <dt>Apertura</dt>
              <dd>{selectedSession.opened_at}</dd>
            </div>
            {selectedSession.closing_amount !== null && (
              <>
                <div>
                  <dt>Cierre declarado</dt>
                  <dd>{selectedSession.closing_amount}</dd>
                </div>
                <div>
                  <dt>Hora de cierre</dt>
                  <dd>{selectedSession.closed_at}</dd>
                </div>
              </>
            )}
          </dl>
          {selectedSession.status === 'open' && (
            <form className="identity-form" onSubmit={(event) => void close(event)}>
              <label>
                Importe declarado al cierre
                <input
                  name="closing_amount"
                  type="number"
                  min="-9999999999999999.99"
                  max="9999999999999999.99"
                  step="0.01"
                  required
                />
              </label>
              <button className="button button--primary" type="submit" disabled={busy}>
                {busy ? 'Guardando…' : 'Registrar cierre'}
              </button>
            </form>
          )}
        </section>
      )}

      <section className="panel" aria-labelledby="cash-open-heading">
        <h2 id="cash-open-heading">Declarar apertura</h2>
        <form className="identity-form" onSubmit={(event) => void open(event)}>
          <label>
            Importe declarado al abrir
            <input
              name="opening_amount"
              type="number"
              min="-9999999999999999.99"
              max="9999999999999999.99"
              step="0.01"
              required
            />
          </label>
          <button className="button button--primary" type="submit" disabled={busy || !companyId}>
            {busy ? 'Guardando…' : 'Registrar apertura'}
          </button>
        </form>
        <p className="meta">
          Importes enviados y mostrados como texto decimal, sin cálculos ni redondeos en el
          navegador.
        </p>
      </section>
    </div>
  )
}
