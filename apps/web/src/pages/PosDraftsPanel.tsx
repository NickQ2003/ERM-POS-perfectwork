import { useCallback, useEffect, useRef, useState } from 'react'

import './PosDraftsPanel.css'

export type PosCatalogItem = {
  product_id: string
  product_name: string
  variant_id: string
  sku: string
  variant_name: string
  stock: { physical: string; reserved: string; available: string }
}

export type PosCatalogPage = {
  items: PosCatalogItem[]
  limit: number
  offset: number
}

export type PosDraftLine = { variant_id: string; quantity: string }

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
}

type PosDraftsPanelProps = {
  access: PosDraftsAccess
  onExpired: () => void
}

type RequestError = Error & { status?: number }
type DraftLine = PosDraftLine & { sku: string; productName: string; variantName: string }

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
    }
  }, [startCatalog, startDrafts])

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

  async function createDraft() {
    if (createInFlight.current || lines.length === 0) return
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
    const fingerprint = JSON.stringify(payload)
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
      const created = await access.create(payload, pendingCreate.current.key)
      if (!mounted.current || controller.signal.aborted) return
      pendingCreate.current = null
      setLines([])
      setCanRetryCreate(false)
      setMessage(`Borrador ${created.id} creado.`)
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
        <p>Consulta disponibilidad de esta sede y prepara pedidos sin confirmar ventas.</p>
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
                    disabled={selected || lines.length >= 100}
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
            <h3 id="pos-create-heading">Nuevo borrador</h3>
            <p>Sin cliente, reserva, cobro ni confirmación de venta.</p>
          </div>
        </div>
        {lines.length === 0 ? (
          <p className="pos-drafts__empty">
            Añade variantes del catálogo para preparar un borrador.
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void createDraft()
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
                      onChange={(event) => updateQuantity(line.variant_id, event.target.value)}
                      aria-label={`Cantidad ${line.sku}`}
                    />
                  </label>
                  <button
                    type="button"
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
                  <button type="button" onClick={() => void createDraft()}>
                    Reintentar creación
                  </button>
                )}
              </div>
            )}
            <div className="pos-drafts__actions">
              <span>{lines.length} de 100 variantes</span>
              <button type="submit" className="pos-drafts__primary" disabled={creating}>
                {creating ? 'Creando…' : 'Crear borrador'}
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
              </li>
            ))}
          </ul>
        ) : (
          <p role="status">No hay borradores registrados para esta sede.</p>
        )}
      </section>
      <p className="pos-drafts__note" role="note">
        La disponibilidad es informativa. Crear un borrador no reserva existencias ni registra una
        venta.
      </p>
    </div>
  )
}
