import { useCallback, useEffect, useRef, useState } from 'react'

import { useAuth } from '../auth/auth-context'
import './console-pages.css'

type Company = { id: string; name: string }
type Customer = { id: string; name: string }
type CustomerPage = { items: Customer[]; total: number }
type Product = { id: string; name: string; is_active: boolean }
type Variant = { id: string; sku: string; name: string; is_active: boolean }
type OrderItem = { id: string; variant_id: string; quantity: string }
type Order = {
  id: string
  company_id: string
  customer_id: string | null
  channel: string
  status: string
  created_by: string
  created_at: string
  items: OrderItem[]
}
type Line = { variant_id: string; quantity: string }
type Channel = 'pos' | 'perfectwork_web' | 'supercupos_web'
type QuantityEdit = { orderId: string; itemId: string; quantity: string }
type AddItemDraft = { orderId: string; variantId: string; quantity: string }
type RemoveItemDraft = { orderId: string; itemId: string; variantId: string }

const channels: Channel[] = ['pos', 'perfectwork_web', 'supercupos_web']

export function DraftOrdersPage() {
  const { request: authenticatedRequest, user } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [variants, setVariants] = useState<Variant[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [createdFrom, setCreatedFrom] = useState('')
  const [createdTo, setCreatedTo] = useState('')
  const [offset, setOffset] = useState(0)
  const [hasNextPage, setHasNextPage] = useState(false)
  const [companyId, setCompanyId] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null)
  const [customers, setCustomers] = useState<Customer[]>([])
  const [customerTotal, setCustomerTotal] = useState(0)
  const [customerOffset, setCustomerOffset] = useState(0)
  const [customerSearchInput, setCustomerSearchInput] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [customersLoading, setCustomersLoading] = useState(true)
  const [channel, setChannel] = useState<Channel>('pos')
  const [productId, setProductId] = useState('')
  const [lines, setLines] = useState<Line[]>([{ variant_id: '', quantity: '1' }])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [creating, setCreating] = useState(false)
  const [lineErrors, setLineErrors] = useState<Record<string, string>>({})
  const [quantityEdit, setQuantityEdit] = useState<QuantityEdit | null>(null)
  const [quantityEditError, setQuantityEditError] = useState('')
  const [savingItemId, setSavingItemId] = useState('')
  const [addItemDraft, setAddItemDraft] = useState<AddItemDraft | null>(null)
  const [addingItem, setAddingItem] = useState(false)
  const [addItemError, setAddItemError] = useState('')
  const [removeItemDraft, setRemoveItemDraft] = useState<RemoveItemDraft | null>(null)
  const [removingItemId, setRemovingItemId] = useState('')
  const removeCancelRef = useRef<HTMLButtonElement>(null)
  const removeTriggerRef = useRef<HTMLButtonElement | null>(null)
  const orderListHeadingRef = useRef<HTMLHeadingElement>(null)
  const addItemInFlight = useRef(false)
  const pendingCreate = useRef<{ body: string; key: string } | null>(null)
  const createInFlight = useRef(false)
  const pendingQuantityEdit = useRef<{ fingerprint: string; key: string } | null>(null)
  const quantityEditInFlight = useRef(false)
  const pendingAddItem = useRef<{ fingerprint: string; key: string } | null>(null)
  const pendingRemoveItem = useRef<{ fingerprint: string; key: string } | null>(null)
  const removeItemInFlight = useRef(false)

  useEffect(() => {
    if (!removeItemDraft) return
    removeCancelRef.current?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !removeItemInFlight.current) {
        setRemoveItemDraft(null)
        requestAnimationFrame(() => removeTriggerRef.current?.focus())
      } else if (event.key === 'Tab') {
        const dialog = document.querySelector<HTMLElement>('[role="alertdialog"]')
        const focusable = dialog?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )
        if (!focusable?.length) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [removeItemDraft])

  function closeRemoveDialog() {
    if (removeItemInFlight.current) return
    setRemoveItemDraft(null)
    requestAnimationFrame(() => removeTriggerRef.current?.focus())
  }

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const loadOrders = useCallback(
    async (id = companyId, pageOffset = offset) => {
      if (!id) {
        setOrders([])
        return
      }
      setLoading(true)
      try {
        const params = new URLSearchParams({
          company_id: id,
          status: 'draft',
          limit: '50',
          offset: String(pageOffset),
        })
        if (createdFrom) params.set('created_from', `${createdFrom}T00:00:00.000Z`)
        if (createdTo) params.set('created_to', `${createdTo}T23:59:59.999Z`)
        const result = await request<Order[]>(`/orders?${params}`)
        setOrders(result)
        setHasNextPage(result.length === 50)
        setError('')
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los borradores.')
      } finally {
        setLoading(false)
      }
    },
    [companyId, createdFrom, createdTo, offset, request],
  )

  useEffect(() => {
    if (!companyId) return
    const timer = window.setTimeout(() => void loadOrders(companyId, offset), 0)
    return () => window.clearTimeout(timer)
  }, [companyId, createdFrom, createdTo, offset, loadOrders])

  useEffect(() => {
    let active = true
    void Promise.all([
      request<Company[]>('/companies'),
      request<{ data: Product[] }>('/catalog/products?page=1&page_size=100'),
    ])
      .then(([companyList, productPage]) => {
        if (active) {
          setCompanies(companyList)
          setProducts(productPage.data.filter((product) => product.is_active))
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las opciones.')
      })
    return () => {
      active = false
    }
  }, [request])

  useEffect(() => {
    let active = true
    const params = new URLSearchParams({ limit: '50', offset: String(customerOffset) })
    if (customerSearch) params.set('search', customerSearch)
    void request<CustomerPage>(`/customers?${params}`)
      .then((page) => {
        if (!active) return
        const pageCustomers = page.items ?? []
        setCustomers(pageCustomers)
        setCustomerTotal(page.total ?? pageCustomers.length)
        setError('')
      })
      .catch((reason: unknown) => {
        if (!active) return
        setCustomers([])
        setCustomerTotal(0)
        setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los clientes.')
      })
      .finally(() => {
        if (active) setCustomersLoading(false)
      })
    return () => {
      active = false
    }
  }, [customerOffset, customerSearch, request])

  useEffect(() => {
    let active = true
    if (productId) {
      void request<{ data: Variant[] }>(
        `/catalog/products/${productId}/variants?page=1&page_size=100`,
      )
        .then((result) => {
          if (active) setVariants(result.data.filter((variant) => variant.is_active))
        })
        .catch((reason: unknown) => {
          if (active)
            setError(reason instanceof Error ? reason.message : 'No se pudieron cargar variantes.')
        })
    }
    return () => {
      active = false
    }
  }, [productId, request])

  async function createDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId || createInFlight.current) return
    const errors: Record<string, string> = {}
    lines.forEach((line, index) => {
      if (!line.variant_id) errors[`variant-${index}`] = 'Selecciona una variante.'
      if (!/^(?:\d+)(?:\.\d{1,6})?$/.test(line.quantity) || /^0+(?:\.0+)?$/.test(line.quantity))
        errors[`quantity-${index}`] =
          'Ingresa una cantidad decimal mayor que cero (máximo 6 decimales).'
    })
    if (Object.keys(errors).length) {
      setLineErrors(errors)
      setError(
        'Selecciona una variante y una cantidad decimal mayor que cero (máximo 6 decimales) en cada línea.',
      )
      return
    }
    setLineErrors({})
    setError('')
    const body = JSON.stringify({
      company_id: companyId,
      customer_id: customerId || null,
      channel,
      items: lines.map((line) => ({ variant_id: line.variant_id, quantity: line.quantity })),
    })
    if (pendingCreate.current?.body !== body) {
      pendingCreate.current = { body, key: crypto.randomUUID() }
    }
    const idempotencyKey = pendingCreate.current.key
    createInFlight.current = true
    setCreating(true)
    try {
      const order = await request<Order>('/orders', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      })
      pendingCreate.current = null
      setMessage(`Borrador creado: ${order.id}`)
      setLines([{ variant_id: '', quantity: '1' }])
      setCustomerId('')
      setSelectedCustomer(null)
      await loadOrders(companyId)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo crear el borrador.')
    } finally {
      createInFlight.current = false
      setCreating(false)
    }
  }

  async function updateItemQuantity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!quantityEdit || quantityEditInFlight.current) return
    if (
      !/^(?:\d+)(?:\.\d{1,6})?$/.test(quantityEdit.quantity) ||
      /^0+(?:\.0+)?$/.test(quantityEdit.quantity)
    ) {
      setQuantityEditError('Ingresa una cantidad decimal mayor que cero (máximo 6 decimales).')
      return
    }
    setQuantityEditError('')
    setError('')
    const body = JSON.stringify({ quantity: quantityEdit.quantity })
    const fingerprint = JSON.stringify([user?.id, quantityEdit.orderId, quantityEdit.itemId, body])
    if (pendingQuantityEdit.current?.fingerprint !== fingerprint) {
      pendingQuantityEdit.current = { fingerprint, key: crypto.randomUUID() }
    }
    const key = pendingQuantityEdit.current.key
    quantityEditInFlight.current = true
    setSavingItemId(quantityEdit.itemId)
    try {
      await request<OrderItem>(`/orders/${quantityEdit.orderId}/items/${quantityEdit.itemId}`, {
        method: 'PATCH',
        body,
        headers: { 'Idempotency-Key': key },
      })
      pendingQuantityEdit.current = null
      setOrders((current) =>
        current.map((order) =>
          order.id === quantityEdit.orderId
            ? {
                ...order,
                items: order.items.map((item) =>
                  item.id === quantityEdit.itemId
                    ? { ...item, quantity: quantityEdit.quantity }
                    : item,
                ),
              }
            : order,
        ),
      )
      setMessage(`Cantidad actualizada para el artículo ${quantityEdit.itemId} del borrador.`)
      setQuantityEdit(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar la cantidad.')
    } finally {
      quantityEditInFlight.current = false
      setSavingItemId('')
    }
  }

  async function addItemToDraft(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!addItemDraft || addItemInFlight.current) return
    if (
      !addItemDraft.variantId ||
      !/^(?:\d+)(?:\.\d{1,6})?$/.test(addItemDraft.quantity) ||
      /^0+(?:\.0+)?$/.test(addItemDraft.quantity)
    ) {
      setAddItemError(
        'Selecciona una variante e ingresa una cantidad decimal mayor que cero (máximo 6 decimales).',
      )
      return
    }
    setAddItemError('')
    const body = JSON.stringify({
      variant_id: addItemDraft.variantId,
      quantity: addItemDraft.quantity,
    })
    const fingerprint = JSON.stringify([user?.id, addItemDraft.orderId, body])
    if (pendingAddItem.current?.fingerprint !== fingerprint) {
      pendingAddItem.current = { fingerprint, key: crypto.randomUUID() }
    }
    addItemInFlight.current = true
    setAddingItem(true)
    try {
      await request<OrderItem>(`/orders/${addItemDraft.orderId}/items`, {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': pendingAddItem.current.key },
      })
      pendingAddItem.current = null
      setMessage(`Artículo agregado al borrador ${addItemDraft.orderId}.`)
      setAddItemDraft(null)
      await loadOrders(companyId)
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'No se pudo agregar el artículo al borrador.',
      )
    } finally {
      addItemInFlight.current = false
      setAddingItem(false)
    }
  }

  async function removeDraftItem() {
    if (!removeItemDraft || removeItemInFlight.current) return
    setError('')
    const fingerprint = JSON.stringify([user?.id, removeItemDraft.orderId, removeItemDraft.itemId])
    if (pendingRemoveItem.current?.fingerprint !== fingerprint) {
      pendingRemoveItem.current = { fingerprint, key: crypto.randomUUID() }
    }
    removeItemInFlight.current = true
    setRemovingItemId(removeItemDraft.itemId)
    try {
      await request<null>(`/orders/${removeItemDraft.orderId}/items/${removeItemDraft.itemId}`, {
        method: 'DELETE',
        headers: { 'Idempotency-Key': pendingRemoveItem.current.key },
      })
      pendingRemoveItem.current = null
      setOrders((current) =>
        current.map((order) =>
          order.id === removeItemDraft.orderId
            ? { ...order, items: order.items.filter((item) => item.id !== removeItemDraft.itemId) }
            : order,
        ),
      )
      setMessage(`Artículo quitado del borrador ${removeItemDraft.orderId}.`)
      setRemoveItemDraft(null)
      requestAnimationFrame(() => orderListHeadingRef.current?.focus())
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'No se pudo quitar el artículo del borrador.',
      )
    } finally {
      removeItemInFlight.current = false
      setRemovingItemId('')
    }
  }

  function searchCustomers() {
    if (customerSearchInput.trim() !== customerSearch || customerOffset !== 0)
      setCustomersLoading(true)
    setCustomerOffset(0)
    setCustomerSearch(customerSearchInput.trim())
  }

  return (
    <div className="page page--console">
      <header className="page-header">
        <p className="eyebrow">Pedidos</p>
        <h1>Borradores de pedidos</h1>
        <p className="lead">
          Los borradores no son ventas: no confirman una venta, no cobran ni mueven inventario.
        </p>
      </header>
      <p className="notice" role="note">
        Este flujo solo crea y consulta pedidos en estado borrador. No existe aquí una acción de
        confirmar, cobrar o descontar existencias.
      </p>
      {error && (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {removeItemDraft && (
        <section
          className="panel"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="remove-item-heading"
          aria-describedby="remove-item-description"
        >
          <h2 id="remove-item-heading">¿Quitar este artículo del borrador?</h2>
          <p id="remove-item-description">
            Se quitará el artículo {removeItemDraft.variantId}. Esta acción no confirma una venta ni
            modifica existencias o pagos.
          </p>
          <div className="identity-actions">
            <button
              type="button"
              ref={removeCancelRef}
              onClick={closeRemoveDialog}
              disabled={Boolean(removingItemId)}
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void removeDraftItem()}
              disabled={Boolean(removingItemId)}
            >
              {removingItemId ? 'Quitando…' : 'Quitar línea'}
            </button>
          </div>
        </section>
      )}
      <section className="panel" aria-labelledby="create-draft-heading">
        <h2 id="create-draft-heading">Crear borrador</h2>
        <form className="identity-form" onSubmit={createDraft}>
          <label>
            Empresa
            <select
              required
              value={companyId}
              onChange={(event) => {
                setCompanyId(event.target.value)
                setOffset(0)
              }}
            >
              <option value="">Seleccionar empresa…</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Canal
            <select value={channel} onChange={(event) => setChannel(event.target.value as Channel)}>
              {channels.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cliente (opcional)
            <select
              value={customerId}
              onChange={(event) => {
                const id = event.target.value
                setCustomerId(id)
                setSelectedCustomer(customers.find((customer) => customer.id === id) ?? null)
              }}
            >
              <option value="">Sin cliente</option>
              {selectedCustomer &&
                !customers.some((customer) => customer.id === selectedCustomer.id) && (
                  <option value={selectedCustomer.id}>{selectedCustomer.name}</option>
                )}
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <div className="identity-actions" role="search">
              <label>
                Buscar cliente
                <input
                  type="search"
                  value={customerSearchInput}
                  maxLength={200}
                  onChange={(event) => setCustomerSearchInput(event.target.value)}
                />
              </label>
              <button type="button" onClick={searchCustomers} disabled={customersLoading}>
                Buscar
              </button>
            </div>
            {customersLoading ? (
              <p role="status" aria-busy="true">
                Cargando clientes…
              </p>
            ) : (
              <div className="identity-actions" aria-label="Paginación de clientes">
                <span aria-live="polite">{customerTotal} clientes disponibles</span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomersLoading(true)
                    setCustomerOffset((current) => Math.max(0, current - 50))
                  }}
                  disabled={customerOffset === 0}
                >
                  Clientes anteriores
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomersLoading(true)
                    setCustomerOffset((current) => current + 50)
                  }}
                  disabled={customerOffset + 50 >= customerTotal}
                >
                  Más clientes
                </button>
              </div>
            )}
            <p className="meta">Los clientes no se asignan automáticamente a ninguna empresa.</p>
          </div>
          <label>
            Producto
            <select
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value)
                setVariants([])
                setLines((current) => current.map((line) => ({ ...line, variant_id: '' })))
              }}
            >
              <option value="">Seleccionar producto…</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </label>
          {lines.map((line, index) => (
            <fieldset className="identity-actions" key={index}>
              <legend>Artículo {index + 1}</legend>
              <label>
                Variante
                <select
                  required
                  value={line.variant_id}
                  aria-invalid={Boolean(lineErrors[`variant-${index}`])}
                  aria-describedby={
                    lineErrors[`variant-${index}`] ? `variant-error-${index}` : undefined
                  }
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, variant_id: event.target.value } : item,
                      ),
                    )
                  }
                >
                  <option value="">Seleccionar variante…</option>
                  {variants.map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.sku} — {variant.name}
                    </option>
                  ))}
                </select>
                {lineErrors[`variant-${index}`] && (
                  <p id={`variant-error-${index}`} className="notice notice--error">
                    {lineErrors[`variant-${index}`]}
                  </p>
                )}
              </label>
              <label>
                Cantidad (decimal)
                <input
                  required
                  inputMode="decimal"
                  value={line.quantity}
                  aria-invalid={Boolean(lineErrors[`quantity-${index}`])}
                  aria-describedby={
                    lineErrors[`quantity-${index}`] ? `quantity-error-${index}` : 'quantity-help'
                  }
                  onChange={(event) =>
                    setLines((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, quantity: event.target.value } : item,
                      ),
                    )
                  }
                />
                {lineErrors[`quantity-${index}`] && (
                  <p id={`quantity-error-${index}`} className="notice notice--error">
                    {lineErrors[`quantity-${index}`]}
                  </p>
                )}
              </label>
              {lines.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setLines((current) => current.filter((_, itemIndex) => itemIndex !== index))
                  }
                >
                  Quitar artículo {index + 1}
                </button>
              )}
            </fieldset>
          ))}
          <p id="quantity-help" className="meta">
            La cantidad se envía como texto decimal, sin conversión a número flotante (hasta 6
            decimales).
          </p>
          <div className="identity-actions">
            <button
              type="button"
              onClick={() => setLines((current) => [...current, { variant_id: '', quantity: '1' }])}
              disabled={lines.length >= 100}
            >
              Añadir artículo
            </button>
            <button className="button button--primary" type="submit" disabled={creating}>
              {creating ? 'Creando borrador…' : 'Crear borrador'}
            </button>
          </div>
        </form>
      </section>
      <section className="panel" aria-labelledby="draft-list-heading">
        <h2 id="draft-list-heading" ref={orderListHeadingRef} tabIndex={-1}>
          Pedidos de la empresa seleccionada
        </h2>
        <div className="identity-form">
          <label>
            Desde
            <input
              type="date"
              value={createdFrom}
              onChange={(event) => {
                setCreatedFrom(event.target.value)
                setOffset(0)
              }}
            />
          </label>
          <label>
            Hasta
            <input
              type="date"
              value={createdTo}
              onChange={(event) => {
                setCreatedTo(event.target.value)
                setOffset(0)
              }}
            />
          </label>
        </div>
        <button type="button" onClick={() => void loadOrders()} disabled={!companyId || loading}>
          Actualizar lista
        </button>
        {loading ? (
          <p role="status" aria-busy="true">
            Cargando pedidos…
          </p>
        ) : orders.length === 0 ? (
          <p>No hay pedidos para esta empresa.</p>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Estado</th>
                  <th>Canal</th>
                  <th>Creado</th>
                  <th>Artículos</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr key={order.id}>
                    <td>{order.id}</td>
                    <td>{order.status}</td>
                    <td>{order.channel}</td>
                    <td>{order.created_at}</td>
                    <td>
                      <ul>
                        {order.items.map((item) => (
                          <li key={item.id}>
                            {quantityEdit?.itemId === item.id &&
                            quantityEdit.orderId === order.id ? (
                              <form className="identity-actions" onSubmit={updateItemQuantity}>
                                <label>
                                  Cantidad para artículo {item.variant_id}
                                  <input
                                    inputMode="decimal"
                                    value={quantityEdit.quantity}
                                    aria-invalid={Boolean(quantityEditError)}
                                    aria-describedby={
                                      quantityEditError
                                        ? 'draft-item-quantity-error'
                                        : 'draft-item-quantity-help'
                                    }
                                    onChange={(event) => {
                                      setQuantityEdit({
                                        ...quantityEdit,
                                        quantity: event.target.value,
                                      })
                                      setQuantityEditError('')
                                    }}
                                  />
                                </label>
                                <button type="submit" disabled={savingItemId === item.id}>
                                  {savingItemId === item.id ? 'Guardando…' : 'Guardar cantidad'}
                                </button>
                                <button
                                  type="button"
                                  disabled={savingItemId === item.id}
                                  onClick={() => {
                                    setQuantityEdit(null)
                                    setQuantityEditError('')
                                  }}
                                >
                                  Cancelar
                                </button>
                                <span id="draft-item-quantity-help" className="meta">
                                  Texto decimal hasta 6 decimales; el pedido sigue siendo borrador.
                                </span>
                                {quantityEditError && (
                                  <span
                                    id="draft-item-quantity-error"
                                    className="notice notice--error"
                                    role="alert"
                                  >
                                    {quantityEditError}
                                  </span>
                                )}
                              </form>
                            ) : (
                              <>
                                {item.variant_id}: {item.quantity}{' '}
                                {order.status === 'draft' && order.items.length > 1 && (
                                  <button
                                    type="button"
                                    aria-label={`Quitar artículo ${item.variant_id} del borrador`}
                                    disabled={Boolean(removingItemId)}
                                    onClick={(event) => {
                                      removeTriggerRef.current = event.currentTarget
                                      setError('')
                                      setMessage('')
                                      setRemoveItemDraft({
                                        orderId: order.id,
                                        itemId: item.id,
                                        variantId: item.variant_id,
                                      })
                                    }}
                                  >
                                    Quitar artículo
                                  </button>
                                )}
                                {order.status === 'draft' && (
                                  <button
                                    type="button"
                                    aria-label={`Editar cantidad para artículo ${item.variant_id}`}
                                    onClick={() => {
                                      pendingQuantityEdit.current = null
                                      setQuantityEdit({
                                        orderId: order.id,
                                        itemId: item.id,
                                        quantity: item.quantity,
                                      })
                                      setQuantityEditError('')
                                      setError('')
                                      setMessage('')
                                    }}
                                  >
                                    Editar cantidad
                                  </button>
                                )}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                      {order.status === 'draft' &&
                        (addItemDraft?.orderId === order.id ? (
                          <form className="identity-actions" onSubmit={addItemToDraft}>
                            <label>
                              Variante para pedido {order.id}
                              <select
                                required
                                value={addItemDraft.variantId}
                                onChange={(event) => {
                                  setAddItemDraft({
                                    ...addItemDraft,
                                    variantId: event.target.value,
                                  })
                                  setAddItemError('')
                                }}
                              >
                                <option value="">Seleccionar variante…</option>
                                {variants.map((variant) => (
                                  <option key={variant.id} value={variant.id}>
                                    {variant.sku} — {variant.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Cantidad para pedido {order.id}
                              <input
                                inputMode="decimal"
                                required
                                value={addItemDraft.quantity}
                                onChange={(event) => {
                                  setAddItemDraft({ ...addItemDraft, quantity: event.target.value })
                                  setAddItemError('')
                                }}
                              />
                            </label>
                            <button type="submit" disabled={addingItem}>
                              {addingItem ? 'Agregando…' : 'Agregar artículo'}
                            </button>
                            <button
                              type="button"
                              disabled={addingItem}
                              onClick={() => setAddItemDraft(null)}
                            >
                              Cancelar
                            </button>
                            {addItemError && (
                              <span role="alert" className="notice notice--error">
                                {addItemError}
                              </span>
                            )}
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              pendingAddItem.current = null
                              setAddItemDraft({ orderId: order.id, variantId: '', quantity: '1' })
                              setAddItemError('')
                              setError('')
                              setMessage('')
                            }}
                          >
                            Agregar artículo al borrador {order.id}
                          </button>
                        ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <nav aria-label="Paginación de borradores" className="identity-actions">
          <button
            type="button"
            onClick={() => setOffset((current) => Math.max(0, current - 50))}
            disabled={offset === 0 || loading}
          >
            Página anterior
          </button>
          <span aria-live="polite">Página {Math.floor(offset / 50) + 1}</span>
          <button
            type="button"
            onClick={() => setOffset((current) => current + 50)}
            disabled={!hasNextPage || loading}
          >
            Página siguiente
          </button>
        </nav>
      </section>
    </div>
  )
}
