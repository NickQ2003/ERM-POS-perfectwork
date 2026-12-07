import type { PosRequest } from './pos-request'

export type PosCashSession = {
  id: string
  status: 'open' | 'closed'
  opening_amount: string
  closing_amount: string | null
  opened_at: string
  closed_at: string | null
  sales_cash_amount?: string
  expected_cash_amount?: string
  closing_difference?: string | null
}

export type PosCashAccess = {
  list: (signal: AbortSignal) => Promise<{ items: PosCashSession[] }>
  open: (amount: string, key: string) => Promise<PosCashSession>
  close: (id: string, amount: string, key: string) => Promise<PosCashSession>
}

export class PosCashError extends Error {
  constructor(readonly status: number) {
    const message =
      status === 403
        ? 'Tu perfil no tiene acceso a caja en esta sede.'
        : status === 503
          ? 'La caja POS no está habilitada.'
          : status === 409
            ? 'La caja cambió desde la última consulta. Actualiza el estado e inténtalo de nuevo.'
            : 'No se pudo completar la operación de caja.'
    super(message)
  }
}

export function createPosCashAccess(send: PosRequest): PosCashAccess {
  const sessionsPath = '/cash/sessions'
  const fail = (status: number) => new PosCashError(status)
  return {
    list: (signal) => send(`${sessionsPath}?limit=10&offset=0`, { signal }, fail),
    open: (amount, key) =>
      send(sessionsPath, { mutation: { body: { opening_amount: amount }, key } }, fail),
    close: (id, amount, key) =>
      send(
        `${sessionsPath}/${encodeURIComponent(id)}/close`,
        { mutation: { body: { closing_amount: amount }, key } },
        fail,
      ),
  }
}
