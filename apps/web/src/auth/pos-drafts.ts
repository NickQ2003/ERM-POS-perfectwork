import type { PosDraftsAccess } from '../pages/PosDraftsPanel'
import type { PosRequest } from './pos-request'

export function createPosDraftsAccess(send: PosRequest): PosDraftsAccess {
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
  }
}
