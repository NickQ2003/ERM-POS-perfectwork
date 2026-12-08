import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Product = { id: string; name: string }
type Variant = { id: string; sku: string; name: string }
type Owner = { id: string; display_name: string }
type Location = { id: string; name: string }
type Page<T> = { data: T[]; total: number; page: number; page_size: number }
const CATALOG_PAGE_SIZE = 100
const MAX_CATALOG_PAGES = 100

async function loadCatalogItems<T>(request: <R>(path: string) => Promise<R>, path: string) {
  const items: T[] = []
  let pageNumber = 1
  let total = Number.POSITIVE_INFINITY
  while (items.length < total) {
    if (pageNumber > MAX_CATALOG_PAGES)
      throw new Error('La lista supera el límite de carga permitido.')
    const result = await request<Page<T>>(
      `${path}?page=${pageNumber}&page_size=${CATALOG_PAGE_SIZE}`,
    )
    if (
      !Array.isArray(result.data) ||
      !Number.isSafeInteger(result.total) ||
      result.total < 0 ||
      result.page !== pageNumber ||
      !Number.isSafeInteger(result.page_size) ||
      result.page_size < 1
    )
      throw new Error('La respuesta de paginación del catálogo no es válida.')
    items.push(...result.data)
    total = result.total
    if (!result.data.length && items.length < total)
      throw new Error('La respuesta del catálogo no avanzó a la página siguiente.')
    pageNumber += 1
  }
  return items
}
type Availability = {
  physical: string
  reserved: string | null
  available: string | null
}
type Movement = {
  id: string
  movement_type: string
  quantity: string
  balance_after: string
  reason: string
  created_at: string
}
type MovementInput = {
  owner_party_id: string
  variant_id: string
  location_id: string
  movement_type: 'receipt' | 'issue' | 'adjustment'
  quantity: string
  reason: string
  idempotency_key: string
}
type Reservation = {
  id: string
  owner_party_id: string
  variant_id: string
  location_id: string
  quantity: string
  reference: string
  reason: string
  status: 'active' | 'released'
  idempotency_key: string
  created_at: string
  released_at: string | null
}
type ReservationListItem = Pick<
  Reservation,
  | 'id'
  | 'owner_party_id'
  | 'variant_id'
  | 'location_id'
  | 'quantity'
  | 'status'
  | 'created_at'
  | 'released_at'
>
type ReservationInput = Omit<Reservation, 'id' | 'status' | 'created_at' | 'released_at'>
type PendingReservationAction =
  | { kind: 'create'; input: ReservationInput }
  | { kind: 'release'; reservation: Pick<Reservation, 'id'>; idempotency_key: string }

export function InventoryPage() {
  const { request: authenticatedRequest } = useAuth()
  const [products, setProducts] = useState<Product[]>([])
  const [variants, setVariants] = useState<Variant[]>([])
  const [variantsLoading, setVariantsLoading] = useState(false)
  const [owners, setOwners] = useState<Owner[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [productId, setProductId] = useState('')
  const [variantId, setVariantId] = useState('')
  const [ownerId, setOwnerId] = useState('')
  const [locationId, setLocationId] = useState('')
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [movements, setMovements] = useState<Movement[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<MovementInput | null>(null)
  const [reservation, setReservation] = useState<Reservation | null>(null)
  const [reservations, setReservations] = useState<ReservationListItem[]>([])
  const [reservationOffset, setReservationOffset] = useState(0)
  const [reservationsHasNext, setReservationsHasNext] = useState(false)
  const [reservationsLoading, setReservationsLoading] = useState(false)
  const [pendingReservation, setPendingReservation] = useState<PendingReservationAction | null>(
    null,
  )
  const [reservationQuantityError, setReservationQuantityError] = useState('')
  const [quantityError, setQuantityError] = useState('')
  const [offset, setOffset] = useState(0)
  const [hasNextPage, setHasNextPage] = useState(false)
  const [stockLoading, setStockLoading] = useState(false)
  const [loadedSelection, setLoadedSelection] = useState('')
  const requestVersion = useRef(0)
  const reservationRequestVersion = useRef(0)
  const selectionKey = `${ownerId.trim()}|${variantId}|${locationId.trim()}`

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  useEffect(() => {
    let active = true
    async function loadReferences<T>(path: string, setItems: (items: T[]) => void) {
      const pageSize = 100
      const items: T[] = []
      for (let offset = 0; ; offset += pageSize) {
        const page = await request<T[]>(`${path}?limit=${pageSize}&offset=${offset}`)
        items.push(...page)
        if (page.length < pageSize) break
      }
      if (active) setItems(items)
    }
    void Promise.all([
      loadReferences('/inventory/owners', setOwners),
      loadReferences('/inventory/locations', setLocations),
      loadCatalogItems<Product>(request, '/catalog/products').then((items) => {
        if (active) setProducts(items)
      }),
    ])
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : 'No se pudieron cargar las referencias de inventario.',
          )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [request])

  useEffect(() => {
    let active = true
    if (!productId)
      return () => {
        active = false
      }
    void loadCatalogItems<Variant>(request, `/catalog/products/${productId}/variants`)
      .then((items) => {
        if (active) setVariants(items)
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error ? reason.message : 'No se pudieron cargar las variantes.',
          )
      })
      .finally(() => {
        if (active) setVariantsLoading(false)
      })
    return () => {
      active = false
    }
  }, [productId, request])

  function params() {
    return new URLSearchParams({
      owner_party_id: ownerId.trim(),
      variant_id: variantId,
      location_id: locationId.trim(),
    })
  }

  function clearStockResults() {
    requestVersion.current += 1
    setAvailability(null)
    setMovements([])
    setOffset(0)
    setHasNextPage(false)
    setLoadedSelection('')
    setStockLoading(false)
    reservationRequestVersion.current += 1
    setReservations([])
    setReservationOffset(0)
    setReservationsHasNext(false)
    setReservationsLoading(false)
    setReservation(null)
  }

  const loadReservations = useCallback(
    async (pageOffset = 0) => {
      const version = ++reservationRequestVersion.current
      const requestedSelection = selectionKey
      if (!ownerId.trim() || !variantId || !locationId.trim()) return
      setReservationsLoading(true)
      setError('')
      const query = new URLSearchParams({
        owner_party_id: ownerId.trim(),
        variant_id: variantId,
        location_id: locationId.trim(),
      })
      query.set('status', 'active')
      query.set('limit', '100')
      query.set('offset', String(pageOffset))
      try {
        const rows = await request<ReservationListItem[]>(`/inventory/reservations?${query}`)
        if (version !== reservationRequestVersion.current || requestedSelection !== selectionKey)
          return
        setReservations(rows)
        setReservationOffset(pageOffset)
        setReservationsHasNext(rows.length === 100)
      } catch (reason) {
        if (version === reservationRequestVersion.current) {
          setReservations([])
          setReservationsHasNext(false)
          setError(
            reason instanceof Error ? reason.message : 'No se pudieron consultar las reservas.',
          )
        }
      } finally {
        if (version === reservationRequestVersion.current) setReservationsLoading(false)
      }
    },
    [locationId, ownerId, request, selectionKey, variantId],
  )

  useEffect(() => {
    if (!ownerId.trim() || !variantId || !locationId.trim()) return
    let active = true
    void Promise.resolve().then(() => {
      if (active) void loadReservations()
    })
    return () => {
      active = false
    }
  }, [loadReservations, locationId, ownerId, selectionKey, variantId])

  async function loadStock(pageOffset = 0) {
    const version = ++requestVersion.current
    const requestedSelection = selectionKey
    setError('')
    setStockLoading(true)
    try {
      const query = params().toString()
      const [stock, rows] = await Promise.all([
        request<Availability>(`/inventory/availability?${query}`),
        request<Movement[]>(`/inventory/kardex?${query}&offset=${pageOffset}&limit=100`),
      ])
      if (version !== requestVersion.current || requestedSelection !== selectionKey) return
      setAvailability(stock)
      setMovements(rows)
      setOffset(pageOffset)
      setHasNextPage(rows.length === 100)
      setLoadedSelection(requestedSelection)
    } catch (reason) {
      if (version === requestVersion.current) {
        setAvailability(null)
        setMovements([])
        setOffset(0)
        setHasNextPage(false)
        setLoadedSelection('')
        setError(reason instanceof Error ? reason.message : 'No se pudo consultar el inventario.')
      }
    } finally {
      if (version === requestVersion.current) setStockLoading(false)
    }
  }

  async function sendMovement(input: MovementInput) {
    setBusy(true)
    setError('')
    try {
      await request('/inventory/movements', { method: 'POST', body: JSON.stringify(input) })
      setPending(null)
      setMessage('Movimiento registrado.')
      await loadStock()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo registrar el movimiento.')
    } finally {
      setBusy(false)
    }
  }

  async function runReservationAction(action: PendingReservationAction) {
    setBusy(true)
    setError('')
    try {
      const result =
        action.kind === 'create'
          ? await request<Reservation>('/inventory/reservations', {
              method: 'POST',
              body: JSON.stringify(action.input),
            })
          : await request<Reservation>(`/inventory/reservations/${action.reservation.id}/release`, {
              method: 'POST',
              body: JSON.stringify({ idempotency_key: action.idempotency_key }),
            })
      setReservation(result)
      setPendingReservation(null)
      setMessage(action.kind === 'create' ? 'Reserva creada.' : 'Reserva liberada por completo.')
      await loadReservations()
      await loadStock()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo completar la reserva.')
    } finally {
      setBusy(false)
    }
  }

  function submitReservation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const quantity = String(data.get('reservation_quantity'))
    if (!/^\d+(?:\.\d{1,6})?$/.test(quantity) || /^0+(?:\.0+)?$/.test(quantity)) {
      setReservationQuantityError('Ingresa una cantidad positiva con máximo 6 decimales.')
      return
    }
    setReservationQuantityError('')
    const action: PendingReservationAction = {
      kind: 'create',
      input: {
        owner_party_id: ownerId.trim(),
        variant_id: variantId,
        location_id: locationId.trim(),
        quantity,
        reference: String(data.get('reference')).trim(),
        reason: String(data.get('reservation_reason')).trim(),
        idempotency_key: crypto.randomUUID(),
      },
    }
    setPendingReservation(action)
    setMessage('')
    void runReservationAction(action)
  }

  function submitMovement(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const type = String(data.get('movement_type')) as MovementInput['movement_type']
    const rawQuantity = String(data.get('quantity'))
    if (
      !/^[+-]?\d+(?:\.\d{1,6})?$/.test(rawQuantity) ||
      /^[-+]?0+(?:\.0+)?$/.test(rawQuantity) ||
      (type === 'receipt' && rawQuantity.startsWith('-'))
    ) {
      setQuantityError('Ingresa una cantidad distinta de cero, con máximo 6 decimales.')
      return
    }
    setQuantityError('')
    const quantity =
      type === 'issue' ? `-${rawQuantity.replace(/^-/, '')}` : rawQuantity.replace(/^\+/, '')
    const input: MovementInput = {
      owner_party_id: ownerId.trim(),
      variant_id: variantId,
      location_id: locationId.trim(),
      movement_type: type,
      quantity,
      reason: String(data.get('reason')).trim(),
      idempotency_key: crypto.randomUUID(),
    }
    setPending(input)
    setMessage('')
    void sendMovement(input)
  }

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Operación</p>
        <h1>Inventario</h1>
        <p className="lead">Consulta existencias físicas y registra movimientos auditables.</p>
      </header>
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
      <section className="panel" aria-labelledby="stock-heading">
        <h2 id="stock-heading">Existencias y kardex</h2>
        <div className="identity-form">
          <label>
            Propietario
            <select
              value={ownerId}
              onChange={(event) => {
                clearStockResults()
                setOwnerId(event.target.value)
              }}
              required
            >
              <option value="" disabled={!loading && owners.length === 0}>
                {loading
                  ? 'Cargando propietarios…'
                  : owners.length
                    ? 'Seleccionar…'
                    : 'No hay propietarios disponibles'}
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
            <select
              value={locationId}
              onChange={(event) => {
                clearStockResults()
                setLocationId(event.target.value)
              }}
              required
            >
              <option value="" disabled={!loading && locations.length === 0}>
                {loading
                  ? 'Cargando ubicaciones…'
                  : locations.length
                    ? 'Seleccionar…'
                    : 'No hay ubicaciones disponibles'}
              </option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Producto
            <select
              value={productId}
              onChange={(event) => {
                clearStockResults()
                setProductId(event.target.value)
                setVariants([])
                setVariantId('')
                setVariantsLoading(Boolean(event.target.value))
                setError('')
              }}
            >
              <option value="">{variantsLoading ? 'Cargando variantes…' : 'Seleccionar…'}</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Variante
            <select
              value={variantId}
              onChange={(event) => {
                clearStockResults()
                setVariantId(event.target.value)
              }}
              disabled={!productId || variantsLoading}
            >
              <option value="">Seleccionar…</option>
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.sku} — {variant.name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="button button--primary"
            type="button"
            disabled={!ownerId.trim() || !locationId.trim() || !variantId || loading}
            onClick={() => void loadStock()}
          >
            Consultar stock
          </button>
        </div>
        {stockLoading ? (
          <p role="status" aria-busy="true">
            Cargando inventario…
          </p>
        ) : (
          availability &&
          loadedSelection === selectionKey && (
            <dl className="inventory-values">
              <div>
                <dt>Físico</dt>
                <dd>{availability.physical}</dd>
              </div>
              <div>
                <dt>Reservado</dt>
                <dd>{availability.reserved ?? 'Desconocido (no disponible)'}</dd>
              </div>
              <div>
                <dt>Disponible</dt>
                <dd>{availability.available ?? 'Desconocido (no disponible)'}</dd>
              </div>
            </dl>
          )
        )}
        {availability && loadedSelection === selectionKey && (
          <>
            <h3>Kardex reciente</h3>
            {movements.length === 0 ? (
              <p>No hay movimientos registrados.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Fecha</th>
                      <th scope="col">Tipo</th>
                      <th scope="col">Cantidad</th>
                      <th scope="col">Saldo físico</th>
                      <th scope="col">Motivo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((row) => (
                      <tr key={row.id}>
                        <td>
                          {new Intl.DateTimeFormat('es', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(row.created_at))}
                        </td>
                        <td>
                          {{ receipt: 'Recepción', issue: 'Salida', adjustment: 'Ajuste' }[
                            row.movement_type
                          ] ?? row.movement_type}
                        </td>
                        <td>{row.quantity}</td>
                        <td>{row.balance_after}</td>
                        <td>{row.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="identity-actions" aria-label="Paginación del kardex">
              <button
                type="button"
                disabled={offset === 0 || stockLoading}
                onClick={() => void loadStock(Math.max(0, offset - 100))}
              >
                Anterior kardex
              </button>
              <button
                type="button"
                disabled={!hasNextPage || stockLoading}
                onClick={() => void loadStock(offset + 100)}
              >
                Siguiente
              </button>
            </div>
          </>
        )}
      </section>
      <section className="panel" aria-labelledby="movement-heading">
        <h2 id="movement-heading">Registrar movimiento</h2>
        <p className="meta">
          El propietario debe ser una persona natural. Recepción suma, salida resta; ajuste acepta
          signo explícito.
        </p>
        <form className="identity-form" onSubmit={submitMovement}>
          <label>
            Tipo
            <select name="movement_type">
              <option value="receipt">Recepción</option>
              <option value="issue">Salida</option>
              <option value="adjustment">Ajuste</option>
            </select>
          </label>
          <label>
            Cantidad (no cero)
            <input
              name="quantity"
              type="number"
              step="0.000001"
              required
              aria-invalid={Boolean(quantityError)}
              aria-describedby={quantityError ? 'movement-quantity-error' : undefined}
              onChange={() => quantityError && setQuantityError('')}
            />
          </label>
          {quantityError && (
            <p id="movement-quantity-error" className="notice notice--error">
              {quantityError}
            </p>
          )}
          <label>
            Motivo del movimiento
            <input name="reason" maxLength={500} required />
          </label>
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || !ownerId.trim() || !locationId.trim() || !variantId}
          >
            Registrar
          </button>
        </form>
        {pending && !busy && (
          <div className="identity-actions" role="group" aria-label="Reintentar movimiento">
            <span>El envío falló. Reintentar conservará la misma clave de idempotencia.</span>
            <button type="button" disabled={busy} onClick={() => void sendMovement(pending)}>
              Reintentar
            </button>
          </div>
        )}
      </section>
      <section className="panel" aria-labelledby="reservation-heading">
        <h2 id="reservation-heading">Reservas de inventario</h2>
        <p className="meta">
          Solo propietario global. La referencia es texto informativo: no vincula la reserva a un
          pedido. El contrato no informa expiración; las reservas solo se liberan completas.
        </p>
        <form className="identity-form" onSubmit={submitReservation}>
          <label>
            Cantidad a reservar
            <input
              name="reservation_quantity"
              type="number"
              min="0.000001"
              step="0.000001"
              required
              aria-invalid={Boolean(reservationQuantityError)}
              aria-describedby={reservationQuantityError ? 'reservation-quantity-error' : undefined}
              onChange={() => reservationQuantityError && setReservationQuantityError('')}
            />
          </label>
          {reservationQuantityError && (
            <p id="reservation-quantity-error" className="notice notice--error">
              {reservationQuantityError}
            </p>
          )}
          <label>
            Referencia (no se valida contra pedidos)
            <input name="reference" maxLength={255} required />
          </label>
          <label>
            Motivo de la reserva
            <input name="reservation_reason" maxLength={500} required />
          </label>
          <button
            className="button button--primary"
            type="submit"
            disabled={busy || !ownerId.trim() || !locationId.trim() || !variantId}
          >
            Reservar inventario
          </button>
        </form>
        {pendingReservation && !busy && (
          <div className="identity-actions" role="group" aria-label="Reintentar reserva">
            <span>El envío falló. Reintentar conservará la misma clave de idempotencia.</span>
            <button type="button" onClick={() => void runReservationAction(pendingReservation)}>
              Reintentar
            </button>
          </div>
        )}
        <h3>Reservas activas</h3>
        {reservationsLoading ? (
          <p role="status" aria-busy="true">
            Cargando reservas…
          </p>
        ) : reservations.length === 0 ? (
          <p>No hay reservas activas para esta selección.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Creada</th>
                  <th scope="col">Cantidad</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acción</th>
                </tr>
              </thead>
              <tbody>
                {reservations.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {new Intl.DateTimeFormat('es', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(row.created_at))}
                    </td>
                    <td>{row.quantity}</td>
                    <td>{row.status === 'active' ? 'Activa' : 'Liberada'}</td>
                    <td>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          const action: PendingReservationAction = {
                            kind: 'release',
                            reservation: row,
                            idempotency_key: crypto.randomUUID(),
                          }
                          setPendingReservation(action)
                          setMessage('')
                          void runReservationAction(action)
                        }}
                      >
                        Liberar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="identity-actions" aria-label="Paginación de reservas">
          <button
            type="button"
            disabled={reservationOffset === 0 || reservationsLoading}
            onClick={() => void loadReservations(Math.max(0, reservationOffset - 100))}
          >
            Anterior reservas
          </button>
          <button
            type="button"
            disabled={!reservationsHasNext || reservationsLoading}
            onClick={() => void loadReservations(reservationOffset + 100)}
          >
            Siguiente reservas
          </button>
        </div>
        {reservation && (
          <div className="panel" aria-live="polite">
            <h3>Reserva {reservation.status === 'active' ? 'activa' : 'liberada'}</h3>
            <dl className="inventory-values">
              <div>
                <dt>Referencia</dt>
                <dd>{reservation.reference}</dd>
              </div>
              <div>
                <dt>Cantidad</dt>
                <dd>{reservation.quantity}</dd>
              </div>
              <div>
                <dt>Estado</dt>
                <dd>{reservation.status === 'active' ? 'Activa' : 'Liberada'}</dd>
              </div>
            </dl>
            {reservation.status === 'active' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const action: PendingReservationAction = {
                    kind: 'release',
                    reservation,
                    idempotency_key: crypto.randomUUID(),
                  }
                  setPendingReservation(action)
                  setMessage('')
                  void runReservationAction(action)
                }}
              >
                Liberar cantidad completa
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
