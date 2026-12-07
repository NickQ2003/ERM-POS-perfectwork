import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { PosCashError } from '../auth/pos-cash'
import type { PosCashAccess, PosCashSession } from '../auth/pos-cash'

const dates = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'America/Bogota',
})

export function PosCashPanel({ cash, onExpired }: { cash: PosCashAccess; onExpired: () => void }) {
  const [sessions, setSessions] = useState<PosCashSession[] | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const pending = useRef<{ operation: string; key: string } | null>(null)
  const inFlight = useRef(false)
  const mounted = useRef(false)
  const active = sessions?.find((item) => item.status === 'open')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void cash.list(controller.signal).then(
      ({ items }) => {
        if (!controller.signal.aborted) setSessions(items)
      },
      (reason: unknown) => {
        if (controller.signal.aborted) return
        if (reason instanceof PosCashError && reason.status === 401) onExpired()
        else {
          setError(
            reason instanceof PosCashError ? reason.message : 'No se pudo consultar la caja.',
          )
        }
      },
    )
    return () => controller.abort()
  }, [cash, onExpired, refresh])

  function reload() {
    setSessions(null)
    setError('')
    setRefresh((value) => value + 1)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!sessions || inFlight.current) return
    const form = event.currentTarget
    const amount = String(new FormData(form).get('amount') ?? '')
    const operation = `${active?.id ?? 'open'}:${amount}`
    if (pending.current?.operation !== operation)
      pending.current = { operation, key: crypto.randomUUID() }
    const { key } = pending.current
    inFlight.current = true
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (active) await cash.close(active.id, amount, key)
      else await cash.open(amount, key)
      if (!mounted.current) return
      pending.current = null
      form.reset()
      setMessage(active ? 'Cierre registrado.' : 'Apertura registrada.')
      reload()
    } catch (reason) {
      if (!mounted.current) return
      if (reason instanceof PosCashError && reason.status === 401) onExpired()
      else {
        if (reason instanceof PosCashError && [403, 409, 503].includes(reason.status))
          setSessions(null)
        setError(reason instanceof PosCashError ? reason.message : 'No se pudo guardar la caja.')
      }
    } finally {
      inFlight.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <section className="access-session" aria-labelledby="pos-cash-title">
      <h2 id="pos-cash-title">Caja de esta sede</h2>
      <p className="meta">
        {sessions?.some((item) => item.expected_cash_amount !== undefined)
          ? 'El cierre compara el importe declarado con la apertura y los abonos de prueba.'
          : 'Apertura y cierre declarativos.'}
      </p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {!sessions && !error && <p role="status">Consultando caja…</p>}
      {(sessions || error) && (
        <button className="button" type="button" disabled={busy} onClick={reload}>
          Actualizar caja
        </button>
      )}
      {sessions && (
        <>
          <p>
            <strong>{active ? 'Caja abierta' : 'Sin caja abierta'}</strong>
          </p>
          {active?.expected_cash_amount !== undefined && (
            <p>Efectivo esperado: {active.expected_cash_amount} COP</p>
          )}
          {!active && sessions[0]?.closing_difference != null && (
            <p>Diferencia del último cierre: {sessions[0].closing_difference} COP</p>
          )}
          <form className="access-form" onSubmit={(event) => void submit(event)}>
            <label>
              {active ? 'Importe declarado al cierre (COP)' : 'Importe declarado al abrir (COP)'}
              <input name="amount" type="number" min="0" step="0.01" required disabled={busy} />
            </label>
            <button className="button button--primary" type="submit" disabled={busy}>
              {busy ? 'Guardando…' : active ? 'Registrar cierre' : 'Registrar apertura'}
            </button>
          </form>
          {sessions.length > 0 && (
            <details>
              <summary>Últimas sesiones de caja</summary>
              <ul className="panel__list">
                {sessions.map((item) => (
                  <li key={item.id}>
                    Apertura: {dates.format(new Date(item.opened_at))} · {item.opening_amount} COP
                    {item.closed_at && (
                      <>
                        {' · '}Cierre: {dates.format(new Date(item.closed_at))} ·{' '}
                        {item.closing_amount} COP
                      </>
                    )}
                    {item.closing_difference != null &&
                      ` · Diferencia de cierre: ${item.closing_difference} COP`}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  )
}
