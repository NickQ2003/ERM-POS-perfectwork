import type { PosDraftsAccess } from '../pages/PosDraftsPanel'
import type { PosRequest } from './pos-request'

export function createPosDraftsAccess(send: PosRequest): PosDraftsAccess {
  const saleError = (status: number) =>
    Object.assign(
      new Error(
        status === 409
          ? 'La operación no procede. Revisa la caja, el saldo o las reservas de este pedido.'
          : 'No se pudo completar la operación del pedido.',
      ),
      { status },
    )
  return {
    catalog: (offset, signal) =>
      send(`/inventory/catalog?limit=20&offset=${offset}`, { signal }, (status) => {
        const message =
          status === 409
            ? 'Esta sede aún no tiene una ubicación de inventario configurada.'
            : 'No se pudo consultar el catálogo de esta sede.'
        return Object.assign(new Error(message), { status })
      }),
    list: (signal) =>
      send('/orders?limit=10&offset=0', { signal }, (status) =>
        Object.assign(new Error('No se pudieron consultar los borradores.'), { status }),
      ),
    create: (items, key) =>
      send('/orders', { mutation: { body: { items }, key } }, (status) => {
        const message =
          status === 422
            ? 'Revisa las cantidades y que las variantes sigan publicadas para POS.'
            : 'No se pudo guardar el borrador.'
        return Object.assign(new Error(message), { status })
      }),
    quoteStock: (id, signal) =>
      send(`/orders/${encodeURIComponent(id)}/stock-quote`, { signal }, (status) =>
        Object.assign(
          new Error(
            status === 409
              ? 'No hay un precio vigente único para todos los artículos.'
              : 'No se pudo preparar la confirmación del pedido.',
          ),
          { status },
        ),
      ),
    confirmStock: (id, items, key) =>
      send(
        `/orders/${encodeURIComponent(id)}/confirm-stock`,
        { mutation: { body: { items }, key } },
        (status) =>
          Object.assign(
            new Error(
              status === 409
                ? 'Revisa que la caja esté abierta, que haya stock y vuelve a cotizar el pedido.'
                : status === 422
                  ? 'El pedido contiene artículos no aptos para esta demo de stock.'
                  : 'No se pudo confirmar el pedido. Puedes reintentar.',
            ),
            { status },
          ),
      ),
    listConfirmed: (signal) => send('/orders?status=confirmed&limit=10', { signal }, saleError),
    readSale: (id, signal) =>
      send(`/orders/${encodeURIComponent(id)}/stock-sale`, { signal }, saleError),
    payment: (id, amount, key) =>
      send(
        `/orders/${encodeURIComponent(id)}/payments`,
        { mutation: { body: { amount }, key } },
        saleError,
      ),
    deliver: (id, key) =>
      send(
        `/orders/${encodeURIComponent(id)}/deliver-stock`,
        { mutation: { body: {}, key } },
        saleError,
      ),
    update: (id, items, key, expectedItems) =>
      send(
        `/orders/${encodeURIComponent(id)}/items`,
        { mutation: { body: { items, expected_items: expectedItems }, key, method: 'PUT' } },
        (status) =>
          Object.assign(
            new Error(
              status === 422
                ? 'Revisa las cantidades y que todas las variantes sigan publicadas para POS.'
                : status === 409
                  ? 'Este borrador cambió. Actualiza la lista y vuelve a abrirlo antes de guardar.'
                  : 'No se pudo actualizar el borrador.',
            ),
            { status },
          ),
      ),
  }
}
