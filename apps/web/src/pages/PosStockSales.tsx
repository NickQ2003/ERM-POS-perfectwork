import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import type { PosDraft, PosDraftsAccess } from './PosDraftsPanel'

export type PosStockSale = {
  id: string
  total: string
  paid: string
  balance: string
  delivered_at: string | null
  payments: { id: string; amount: string; created_at: string }[]
}

export function PosStockSales({
  access,
  recentOrderId,
  onExpired,
  onDelivered,
}: {
  access: PosDraftsAccess
  recentOrderId: string | undefined
  onExpired: () => void
  onDelivered: () => void
}) {
  const [orders, setOrders] = useState<PosDraft[]>([])
  const [selected, setSelected] = useState<string>()
  const orderId = selected ?? recentOrderId
  const [sale, setSale] = useState<PosStockSale>()
  const [amount, setAmount] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<{ request: string; key: string }>(null)
  const mutation = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    void access.listConfirmed?.(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setOrders(result)
      },
      (reason: Error & { status?: number }) => {
        if (controller.signal.aborted) return
        if (reason.status === 401) onExpired()
        else setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [access, onExpired, recentOrderId])

  useEffect(() => {
    if (!orderId) return
    const controller = new AbortController()
    void access.readSale?.(orderId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setSale(result)
      },
      (reason: Error & { status?: number }) => {
        if (controller.signal.aborted) return
        if (reason.status === 401) onExpired()
        else setError(reason.message)
      },
    )
    return () => controller.abort()
  }, [access, onExpired, orderId])

  useEffect(() => () => mutation.current?.abort(), [])

  async function act(operation: 'payment' | 'deliver', event?: FormEvent) {
    event?.preventDefault()
    if (!orderId || mutation.current) return
    const request = `${orderId}:${operation}:${operation === 'payment' ? amount : ''}`
    if (pending.current?.request !== request) {
      pending.current = { request, key: crypto.randomUUID() }
    }
    const controller = new AbortController()
    mutation.current = controller
    setBusy(true)
    setError('')
    try {
      const key = pending.current.key
      const saved =
        operation === 'payment'
          ? await access.payment?.(orderId, amount, key)
          : await access.deliver?.(orderId, key)
      if (!saved || controller.signal.aborted) return
      pending.current = null
      setSale(saved)
      setAmount('')
      if (operation === 'deliver') onDelivered()
    } catch (reason) {
      if (controller.signal.aborted) return
      if ((reason as { status?: number }).status === 401) onExpired()
      else setError(reason instanceof Error ? reason.message : 'No se pudo completar la operación.')
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const current = sale?.id === orderId ? sale : undefined
  const settled = Boolean(current && /^0+(?:\.0+)?$/.test(current.balance))

  return (
    <section className="pos-drafts__panel" aria-labelledby="pos-stock-sales-heading">
      <h3 id="pos-stock-sales-heading">Pedidos de stock confirmados</h3>
      <p>Abonos en efectivo y entrega de demostración. El comprobante es interno.</p>
      {error && <p role="alert">{error}</p>}
      {orders.length > 0 && (
        <ul className="pos-drafts__orders">
          {orders.map((order) => (
            <li key={order.id}>
              <button
                type="button"
                disabled={busy}
                aria-label={`Abrir pedido confirmado ${order.id}`}
                onClick={() => {
                  setSelected(order.id)
                  setError('')
                  setAmount('')
                }}
              >
                {order.id}
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <>
          <h4>Comprobante interno · {current.id}</h4>
          <dl className="pos-drafts__stock" aria-live="polite">
            <div>
              <dt>Total</dt>
              <dd>{current.total} COP</dd>
            </div>
            <div>
              <dt>Pagado</dt>
              <dd>{current.paid} COP</dd>
            </div>
            <div>
              <dt>Saldo</dt>
              <dd>{current.balance} COP</dd>
            </div>
          </dl>
          {current.payments.length > 0 && (
            <ul aria-label="Abonos registrados">
              {current.payments.map((payment) => (
                <li key={payment.id}>
                  {payment.amount} COP · {payment.id}
                </li>
              ))}
            </ul>
          )}
          {current.delivered_at ? (
            <p role="status">Entregado</p>
          ) : (
            <>
              {!settled && (
                <form className="access-form" onSubmit={(event) => void act('payment', event)}>
                  <label>
                    Abono en efectivo (COP)
                    <input
                      type="text"
                      inputMode="decimal"
                      pattern="[0-9]{1,16}([.][0-9]{1,2})?"
                      value={amount}
                      disabled={busy}
                      onChange={(event) => setAmount(event.target.value)}
                      required
                    />
                  </label>
                  <button type="submit" disabled={busy}>
                    Registrar abono
                  </button>
                </form>
              )}
              <button type="button" disabled={busy || !settled} onClick={() => void act('deliver')}>
                Registrar entrega
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
}
