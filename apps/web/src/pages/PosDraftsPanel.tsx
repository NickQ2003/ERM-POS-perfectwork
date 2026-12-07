import { useCallback, useEffect, useRef, useState } from 'react'

import { PosStockSales, type PosStockSale } from './PosStockSales'
import './PosDraftsPanel.css'

export type PosCatalogItem = {
  product_id: string
  product_name: string
  variant_id: string
  sku: string
  variant_name: string
  unit_price?: string | null
  stock: { physical: string; reserved: string; available: string }
}

export type PosCatalogPage = {
  items: PosCatalogItem[]
  limit: number
  offset: number
  stock_checkout_enabled?: boolean
}

export type PosDraftLine = { variant_id: string; quantity: string }
export type PosQuoteInput = { item_id: string; quantity: string; unit_price: string }
export type PosStockQuote = {
  items: (PosQuoteInput & { sku: string; name: string; total: string })[]
  currency: string
  total: string
}

export type PosDraftItem = { id: string; variant_id: string; quantity: string }

export type PosDraft = {
  id: string
  status: string
  created_at: string
  items: PosDraftItem[]
}

export type PosDraftsAccess = {
  catalog: (offset: number, signal: AbortSignal) => Promise<PosCatalogPage>
  list: (signal: AbortSignal) => Promise<PosDraft[]>
  create: (items: PosDraftLine[], key: string) => Promise<PosDraft>
  quoteStock?: (id: string, signal: AbortSignal) => Promise<PosStockQuote>
  confirmStock?: (id: string, items: PosQuoteInput[], key: string) => Promise<PosDraft>
  listConfirmed?: (signal: AbortSignal) => Promise<PosDraft[]>
  readSale?: (id: string, signal: AbortSignal) => Promise<PosStockSale>
  payment?: (id: string, amount: string, key: string) => Promise<PosStockSale>
  deliver?: (id: string, key: string) => Promise<PosStockSale>
  update?: (
    id: string,
    items: PosDraftLine[],
    key: string,
    expectedItems: PosDraftLine[],
  ) => Promise<PosDraft>
}

type PosDraftsPanelProps = {
  access: PosDraftsAccess
  onExpired: () => void
}

type RequestError = Error & { status?: number }
type DraftLine = PosDraftLine & { sku: string; productName: string; variantName: string }
type DraftEdit = { id: string; expectedItems: PosDraftLine[] }

function errorStatus(reason: unknown) {
  return typeof reason === 'object' && reason !== null && 'status' in reason
    ? (reason as RequestError).status
    : undefined
}

function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : 'No se pudo completar la solicitud.'
}

function isUnavailable(reason: unknown) {
  const status = errorStatus(reason)
  return status === 403 || status === 503
}

export function PosDraftsPanel({ access, onExpired }: PosDraftsPanelProps) {
  const [catalogPage, setCatalogPage] = useState<PosCatalogPage | null>(null)
  const [catalogOffset, setCatalogOffset] = useState(0)
  const [catalogLoading, setCatalogLoading] = useState(true)
  const [catalogError, setCatalogError] = useState('')
  const [catalogUnavailable, setCatalogUnavailable] = useState(false)
  const [drafts, setDrafts] = useState<PosDraft[]>([])
  const [draftsLoading, setDraftsLoading] = useState(true)
  const [draftError, setDraftError] = useState('')
  const [draftUnavailable, setDraftUnavailable] = useState(false)
  const [lines, setLines] = useState<DraftLine[]>([])
  const [editing, setEditing] = useState<DraftEdit | null>(null)
  const editingId = editing?.id
  const editorHeading = useRef<HTMLHeadingElement>(null)
  const [createError, setCreateError] = useState('')
  const [createUnavailable, setCreateUnavailable] = useState(false)
  const [creating, setCreating] = useState(false)
  const [canRetryCreate, setCanRetryCreate] = useState(false)
  const [message, setMessage] = useState('')
  const pendingCreate = useRef<{ fingerprint: string; key: string } | null>(null)
  const createInFlight = useRef(false)
  const mounted = useRef(false)
  const catalogController = useRef<AbortController | null>(null)
  const draftsController = useRef<AbortController | null>(null)
  const createController = useRef<AbortController | null>(null)
  const [checkout, setCheckout] = useState<{ orderId: string; quote: PosStockQuote; key: string }>()
  const [checkoutBusy, setCheckoutBusy] = useState(false)
  const [checkoutError, setCheckoutError] = useState('')
  const [checkoutMessage, setCheckoutMessage] = useState('')
  const [recentOrderId, setRecentOrderId] = useState<string>()
  const checkoutController = useRef<AbortController | null>(null)
  const checkoutHeading = useRef<HTMLHeadingElement>(null)
  const demoCheckout = Boolean(catalogPage?.stock_checkout_enabled && access.confirmStock)

  const loadCatalog = useCallback(
    async (offset: number, signal: AbortSignal) => {
      setCatalogLoading(true)
      try {
        const page = await access.catalog(offset, signal)
        if (signal.aborted) return
        setCatalogPage(page)
        setCatalogOffset(offset)
        setCatalogError('')
        setCatalogUnavailable(false)
      } catch (reason) {
        if (signal.aborted) return
        if (errorStatus(reason) === 401 && mounted.current) onExpired()
        setCatalogPage(null)
        setCatalogError(errorMessage(reason))
        setCatalogUnavailable(isUnavailable(reason))
      } finally {
        if (!signal.aborted) setCatalogLoading(false)
      }
    },
    [access, onExpired],
  )

  const loadDrafts = useCallback(
    async (signal: AbortSignal) => {
      setDraftsLoading(true)
      try {
        const result = await access.list(signal)
        if (signal.aborted) return
        setDrafts(result)
        setDraftError('')
        setDraftUnavailable(false)
      } catch (reason) {
        if (signal.aborted) return
        if (errorStatus(reason) === 401 && mounted.current) onExpired()
        setDrafts([])
        setDraftError(errorMessage(reason))
        setDraftUnavailable(isUnavailable(reason))
      } finally {
        if (!signal.aborted) setDraftsLoading(false)
      }
    },
    [access, onExpired],
  )

  const startCatalog = useCallback(
    (offset: number) => {
      catalogController.current?.abort()
      const controller = new AbortController()
      catalogController.current = controller
      void loadCatalog(offset, controller.signal)
    },
    [loadCatalog],
  )

  const startDrafts = useCallback(() => {
    draftsController.current?.abort()
    const controller = new AbortController()
    draftsController.current = controller
    void loadDrafts(controller.signal)
  }, [loadDrafts])

  useEffect(() => {
    mounted.current = true
    let active = true
    void Promise.resolve().then(() => {
      if (!active || !mounted.current) return
      startCatalog(0)
      startDrafts()
    })
    return () => {
      active = false
      mounted.current = false
      catalogController.current?.abort()
      draftsController.current?.abort()
      createController.current?.abort()
      checkoutController.current?.abort()
    }
  }, [startCatalog, startDrafts])

  useEffect(() => {
    if (checkout) checkoutHeading.current?.focus()
  }, [checkout])

  async function review(orderId: string) {
    if (!access.quoteStock || checkoutController.current || createInFlight.current) return
    const controller = new AbortController()
    checkoutController.current = controller
    setCheckoutBusy(true)
    setCheckout(undefined)
    setCheckoutError('')
    setCheckoutMessage('')
    try {
      const quote = await access.quoteStock(orderId, controller.signal)
      if (!controller.signal.aborted) setCheckout({ orderId, quote, key: crypto.randomUUID() })
    } catch (reason) {
      if (controller.signal.aborted) return
      if (errorStatus(reason) === 401) onExpired()
      setCheckoutError(errorMessage(reason))
    } finally {
      checkoutController.current = null
      if (!controller.signal.aborted) setCheckoutBusy(false)
    }
  }

  async function confirm() {
    if (!checkout || !access.confirmStock || checkoutController.current) return
    const controller = new AbortController()
    checkoutController.current = controller
    setCheckoutBusy(true)
    setCheckoutError('')
    try {
      const { orderId, quote, key } = checkout
      const items = quote.items.map(({ item_id, quantity, unit_price }) => ({
        item_id,
        quantity,
        unit_price,
      }))
      await access.confirmStock(orderId, items, key)
      if (controller.signal.aborted) return
      setCheckout(undefined)
      setRecentOrderId(orderId)
      setCheckoutMessage(`Pedido ${orderId} confirmado: existencias reservadas.`)
      startCatalog(catalogOffset)
      startDrafts()
    } catch (reason) {
      if (controller.signal.aborted) return
      if (errorStatus(reason) === 401) onExpired()
      setCheckoutError(errorMessage(reason))
      if (errorStatus(reason) === 409 || errorStatus(reason) === 422) setCheckout(undefined)
    } finally {
      checkoutController.current = null
      if (!controller.signal.aborted) setCheckoutBusy(false)
    }
  }

  function addLine(item: PosCatalogItem) {
    setLines((current) =>
      current.length >= 100 || current.some((line) => line.variant_id === item.variant_id)
        ? current
        : [
            ...current,
            {
              variant_id: item.variant_id,
              quantity: '1',
              sku: item.sku,
              productName: item.product_name,
              variantName: item.variant_name,
            },
          ],
    )
    setCreateError('')
    setCreateUnavailable(false)
    setCanRetryCreate(false)
  }

  function updateQuantity(variantId: string, quantity: string) {
    setLines((current) =>
      current.map((line) => (line.variant_id === variantId ? { ...line, quantity } : line)),
    )
    setCreateError('')
    setCreateUnavailable(false)
  }

  function beginEdit(order: PosDraft) {
    if (createInFlight.current) return
    if (lines.length && !window.confirm('¿Descartar los cambios sin guardar?')) return
    setEditing({
      id: order.id,
      expectedItems: order.items.map(({ variant_id, quantity }) => ({ variant_id, quantity })),
    })
    setLines(
      order.items.map((item) => {
        const variant = catalogPage?.items.find((entry) => entry.variant_id === item.variant_id)
        return {
          variant_id: item.variant_id,
          quantity: item.quantity,
          sku: variant?.sku ?? item.variant_id,
          productName: variant?.product_name ?? 'Variante del borrador',
          variantName: variant?.variant_name ?? '',
        }
      }),
    )
    setCreateError('')
    setCreateUnavailable(false)
    setCanRetryCreate(false)
    setMessage('')
    editorHeading.current?.focus()
  }

  async function saveDraft() {
    if (createInFlight.current || lines.length === 0) return
    const update = access.update
    if (editing && !update) return
    const invalid = lines.some(
      ({ quantity }) => !/^\d+(?:\.\d{1,6})?$/.test(quantity) || /^0+(?:\.0+)?$/.test(quantity),
    )
    if (invalid) {
      setCreateError(
        'Ingresa para cada artículo una cantidad decimal mayor que cero (máximo 6 decimales).',
      )
      setCreateUnavailable(false)
      return
    }
    const payload = lines.map(({ variant_id, quantity }) => ({ variant_id, quantity }))
    const fingerprint = JSON.stringify([editing, payload])
    if (pendingCreate.current?.fingerprint !== fingerprint) {
      pendingCreate.current = { fingerprint, key: crypto.randomUUID() }
    }

    createInFlight.current = true
    setCreating(true)
    setCanRetryCreate(false)
    setCreateError('')
    setCreateUnavailable(false)
    setMessage('')
    const controller = new AbortController()
    createController.current = controller
    try {
      const key = pendingCreate.current.key
      const saved =
        editing && update
          ? await update(editing.id, payload, key, editing.expectedItems)
          : await access.create(payload, key)
      if (!mounted.current || controller.signal.aborted) return
      pendingCreate.current = null
      setLines([])
      setEditing(null)
      setCanRetryCreate(false)
      setMessage(`Borrador ${saved.id} ${editingId ? 'actualizado' : 'creado'}.`)
      startDrafts()
    } catch (reason) {
      if (!mounted.current || controller.signal.aborted) return
      if (errorStatus(reason) === 401) onExpired()
      setCreateError(errorMessage(reason))
      setCreateUnavailable(isUnavailable(reason))
      setCanRetryCreate(!isUnavailable(reason))
    } finally {
      createInFlight.current = false
      if (mounted.current && !controller.signal.aborted) setCreating(false)
    }
  }

  const hasNextCatalogPage = Boolean(catalogPage && catalogPage.items.length === catalogPage.limit)

  return (
    <div className="pos-drafts">
      <header className="pos-drafts__heading">
        <p className="pos-drafts__eyebrow">Punto de venta</p>
        <h2>Borradores</h2>
        <p>
          {demoCheckout
            ? 'Demo de stock: revisa el importe y reserva existencias con una caja abierta.'
            : 'Consulta disponibilidad de esta sede y prepara pedidos sin confirmar ventas.'}
        </p>
      </header>

      <section className="pos-drafts__panel" aria-labelledby="pos-catalog-heading">
        <div className="pos-drafts__section-heading">
          <div>
            <h3 id="pos-catalog-heading">Catálogo disponible</h3>
            <p>Existencias informativas de la sede POS.</p>
          </div>
          <button
            type="button"
            disabled={catalogLoading || catalogOffset === 0}
            onClick={() => {
              startCatalog(Math.max(0, catalogOffset - (catalogPage?.limit ?? 20)))
            }}
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={catalogLoading || !hasNextCatalogPage}
            onClick={() => {
              startCatalog(catalogOffset + (catalogPage?.limit ?? 20))
            }}
          >
            Siguiente
          </button>
        </div>
        {catalogLoading ? (
          <p role="status" aria-busy="true">
            Cargando catálogo…
          </p>
        ) : catalogUnavailable ? (
          <p role="status" aria-label="Servicio no disponible">
            Catálogo no disponible para esta sesión POS.
          </p>
        ) : catalogError ? (
          <div role="alert" className="pos-drafts__error">
            <span>{catalogError}</span>
            <button
              type="button"
              onClick={() => {
                startCatalog(catalogOffset)
              }}
            >
              Reintentar catálogo
            </button>
          </div>
        ) : catalogPage?.items.length ? (
          <div className="pos-drafts__catalog">
            {catalogPage.items.map((item) => {
              const selected = lines.some((line) => line.variant_id === item.variant_id)
              return (
                <article className="pos-drafts__item" key={item.variant_id}>
                  <div className="pos-drafts__item-copy">
                    <strong>{item.product_name}</strong>
                    <span>
                      {item.sku} · {item.variant_name}
                    </span>
                    {item.unit_price !== undefined && (
                      <span>
                        {item.unit_price
                          ? `${item.unit_price} COP por unidad`
                          : 'Sin precio vigente'}
                      </span>
                    )}
                  </div>
                  <dl className="pos-drafts__stock">
                    <div>
                      <dt>Físico</dt>
                      <dd>{item.stock.physical}</dd>
                    </div>
                    <div>
                      <dt>Reservado</dt>
                      <dd>{item.stock.reserved}</dd>
                    </div>
                    <div>
                      <dt>Disponible</dt>
                      <dd>{item.stock.available}</dd>
                    </div>
                  </dl>
                  <button
                    type="button"
                    disabled={creating || selected || lines.length >= 100}
                    onClick={() => addLine(item)}
                    aria-label={`${selected ? 'Añadido' : 'Añadir'} ${item.sku}`}
                  >
                    {selected ? 'Añadido' : 'Añadir'}
                  </button>
                </article>
              )
            })}
          </div>
        ) : (
          <p role="status">No hay artículos disponibles en el catálogo POS.</p>
        )}
      </section>

      <section className="pos-drafts__panel" aria-labelledby="pos-create-heading">
        <div className="pos-drafts__section-heading">
          <div>
            <h3 id="pos-create-heading" tabIndex={-1} ref={editorHeading}>
              {editingId ? 'Editar borrador' : 'Nuevo borrador'}
            </h3>
            <p>Sin cliente, reserva, cobro ni confirmación de venta.</p>
          </div>
          {editingId && (
            <button
              type="button"
              disabled={creating}
              onClick={() => {
                setEditing(null)
                setLines([])
                setCreateError('')
                setCanRetryCreate(false)
              }}
            >
              Cancelar edición
            </button>
          )}
        </div>
        {lines.length === 0 ? (
          <p className="pos-drafts__empty">
            Añade variantes del catálogo para preparar un borrador.
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void saveDraft()
            }}
          >
            <ul className="pos-drafts__lines">
              {lines.map((line) => (
                <li key={line.variant_id}>
                  <div className="pos-drafts__item-copy">
                    <strong>{line.productName}</strong>
                    <span>
                      {line.sku} · {line.variantName}
                    </span>
                  </div>
                  <label>
                    Cantidad {line.sku}
                    <input
                      inputMode="decimal"
                      value={line.quantity}
                      disabled={creating}
                      onChange={(event) => updateQuantity(line.variant_id, event.target.value)}
                      aria-label={`Cantidad ${line.sku}`}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={creating || (Boolean(editingId) && lines.length === 1)}
                    onClick={() => {
                      setLines((current) =>
                        current.filter((item) => item.variant_id !== line.variant_id),
                      )
                      setCreateError('')
                      setCreateUnavailable(false)
                      setCanRetryCreate(false)
                    }}
                    aria-label={`Quitar ${line.sku}`}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
            {createError && (
              <div
                className="pos-drafts__error"
                role={createUnavailable ? 'status' : 'alert'}
                aria-label={createUnavailable ? 'Servicio no disponible' : undefined}
              >
                <span>{createError}</span>
                {!createUnavailable && canRetryCreate && !creating && (
                  <button type="button" onClick={() => void saveDraft()}>
                    {editingId ? 'Reintentar edición' : 'Reintentar creación'}
                  </button>
                )}
              </div>
            )}
            <div className="pos-drafts__actions">
              <span>{lines.length} de 100 variantes</span>
              <button type="submit" className="pos-drafts__primary" disabled={creating}>
                {creating
                  ? editingId
                    ? 'Guardando…'
                    : 'Creando…'
                  : editingId
                    ? 'Guardar cambios'
                    : 'Crear borrador'}
              </button>
            </div>
          </form>
        )}
        {message && (
          <p role="status" className="pos-drafts__success">
            {message}
          </p>
        )}
      </section>

      <section className="pos-drafts__panel" aria-labelledby="pos-drafts-heading">
        <div className="pos-drafts__section-heading">
          <div>
            <h3 id="pos-drafts-heading">Borradores recientes</h3>
            <p>Pedidos en borrador de la sede actual.</p>
          </div>
          <button
            type="button"
            disabled={draftsLoading}
            onClick={() => {
              startDrafts()
            }}
          >
            Actualizar
          </button>
        </div>
        {draftsLoading ? (
          <p role="status" aria-busy="true">
            Cargando borradores…
          </p>
        ) : draftUnavailable ? (
          <p role="status" aria-label="Servicio no disponible">
            Borradores no disponibles para esta sesión POS.
          </p>
        ) : draftError ? (
          <div role="alert" className="pos-drafts__error">
            <span>{draftError}</span>
            <button
              type="button"
              onClick={() => {
                startDrafts()
              }}
            >
              Reintentar borradores
            </button>
          </div>
        ) : drafts.length ? (
          <ul className="pos-drafts__orders">
            {drafts.map((order) => (
              <li key={order.id}>
                <div>
                  <strong>{order.id}</strong>
                  <span>{new Date(order.created_at).toLocaleString()}</span>
                </div>
                <span className="pos-drafts__badge">{order.status}</span>
                <ul aria-label={`Artículos del borrador ${order.id}`}>
                  {order.items.map((item) => (
                    <li key={item.id}>
                      {item.variant_id} · {item.quantity}
                    </li>
                  ))}
                </ul>
                {access.update && (
                  <button
                    type="button"
                    aria-label={`Editar borrador ${order.id}`}
                    disabled={creating || checkoutBusy || checkout?.orderId === order.id}
                    onClick={() => beginEdit(order)}
                  >
                    Editar
                  </button>
                )}
                {demoCheckout && (
                  <button
                    type="button"
                    aria-label={`Revisar confirmación ${order.id}`}
                    disabled={creating || checkoutBusy || editingId === order.id || !!checkout}
                    onClick={() => void review(order.id)}
                  >
                    Revisar confirmación
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">No hay borradores registrados para esta sede.</p>
        )}
      </section>
      {(checkout || checkoutError || checkoutMessage) && (
        <section className="pos-drafts__panel" aria-labelledby="pos-stock-checkout-heading">
          <h3 id="pos-stock-checkout-heading" ref={checkoutHeading} tabIndex={-1}>
            Confirmar pedido de stock
          </h3>
          {checkoutError && <p role="alert">{checkoutError}</p>}
          {checkoutMessage && <p role="status">{checkoutMessage}</p>}
          {checkout && (
            <>
              <p>La confirmación reserva los artículos. Todavía no registra un cobro.</p>
              <ul>
                {checkout.quote.items.map((line) => (
                  <li key={line.item_id}>
                    {line.sku} · {line.name}: {line.quantity} × {line.unit_price}{' '}
                    {checkout.quote.currency}
                  </li>
                ))}
              </ul>
              <p>
                <strong>
                  Total: {checkout.quote.total} {checkout.quote.currency}
                </strong>
              </p>
              <div className="pos-drafts__actions">
                <button
                  type="button"
                  disabled={checkoutBusy}
                  onClick={() => {
                    setCheckout(undefined)
                    setCheckoutError('')
                  }}
                >
                  Volver al borrador
                </button>
                <button
                  type="button"
                  className="pos-drafts__primary"
                  disabled={checkoutBusy}
                  onClick={() => void confirm()}
                >
                  {checkoutBusy ? 'Confirmando…' : 'Confirmar y reservar'}
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {demoCheckout && access.listConfirmed && (
        <PosStockSales
          key={recentOrderId}
          access={access}
          recentOrderId={recentOrderId}
          onExpired={onExpired}
          onDelivered={() => startCatalog(catalogOffset)}
        />
      )}
      <p className="pos-drafts__note" role="note">
        La disponibilidad es informativa. Crear un borrador no reserva existencias ni registra una
        venta.
      </p>
    </div>
  )
}
