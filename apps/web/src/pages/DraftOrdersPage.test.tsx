import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { DraftOrdersPage } from './DraftOrdersPage'

function renderPage() {
  return render(
    <AuthContext.Provider
      value={{
        user: { id: 'user-1', email: 'owner@example.com' },
        token: 'memory-token',
        loading: false,
        error: null,
        login: vi.fn(),
        logout: vi.fn(),
        request: async <T,>(path: string, init: RequestInit = {}) => {
          const response = await fetch(`/api/v1${path}`, {
            ...init,
            headers: {
              Authorization: 'Bearer memory-token',
              ...(init.body ? { 'Content-Type': 'application/json' } : {}),
              ...init.headers,
            },
          })
          if (!response.ok)
            throw new Error(
              response.status === 401
                ? 'La sesión venció o no es válida. Inicia sesión nuevamente.'
                : response.status === 403
                  ? 'Acceso denegado: requiere rol de propietario global.'
                  : response.status === 422
                    ? 'Revisa los campos e inténtalo nuevamente.'
                    : `No se pudo completar la operación (${response.status}).`,
            )
          return (response.status === 204 ? null : response.json()) as Promise<T>
        },
      }}
    >
      <DraftOrdersPage />
    </AuthContext.Provider>,
  )
}

const products = { data: [{ id: 'product-1', name: 'Camisa', is_active: true }] }
const variants = { data: [{ id: 'variant-1', sku: 'CAM-1', name: 'Camisa M', is_active: true }] }

describe('DraftOrdersPage', () => {
  it('creates and lists a draft with real options, bearer token and decimal text', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (init?.method === 'POST')
        return Response.json(
          {
            id: 'order-1',
            company_id: 'company-1',
            channel: 'pos',
            status: 'draft',
            created_by: 'user-1',
            created_at: '2026-01-01',
            items: [{ id: 'item-1', variant_id: 'variant-1', quantity: '1.25' }],
          },
          { status: 201 },
        )
      return Response.json([
        {
          id: 'order-1',
          company_id: 'company-1',
          channel: 'pos',
          status: 'draft',
          created_by: 'user-1',
          created_at: '2026-01-01',
          items: [{ id: 'item-1', variant_id: 'variant-1', quantity: '1.25' }],
        },
      ])
    })
    renderPage()

    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.clear(screen.getByLabelText(/Cantidad/))
    await user.type(screen.getByLabelText(/Cantidad/), '1.25')
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }))

    expect(await screen.findByText('draft')).toBeInTheDocument()
    expect(screen.getByText(/no son ventas/i)).toBeInTheDocument()
    const createCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(createCall?.[0]).toContain('/orders')
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
      company_id: 'company-1',
      customer_id: null,
      channel: 'pos',
      items: [{ variant_id: 'variant-1', quantity: '1.25' }],
    })
    expect(createCall?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer memory-token' }),
    )
    expect(createCall?.[1]?.headers).toEqual(
      expect.objectContaining({ 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/i) }),
    )
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/orders?company_id=company-1'),
      expect.anything(),
    )
    fetchMock.mockRestore()
  })

  it('associates an optional customer and changes the idempotency key when the customer changes', async () => {
    const user = userEvent.setup()
    let attempts = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/customers?'))
        return Response.json({ items: [{ id: 'customer-1', name: 'Ana' }], total: 1 })
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (init?.method === 'POST') {
        attempts += 1
        if (attempts < 3) throw new TypeError('network error')
        return Response.json({ id: 'order-1' }, { status: 201 })
      }
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.selectOptions(await screen.findByLabelText('Cliente (opcional)'), 'customer-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    const submit = screen.getByRole('button', { name: 'Crear borrador' })
    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('network error')
    await user.selectOptions(screen.getByLabelText('Cliente (opcional)'), '')
    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('network error')
    await user.selectOptions(screen.getByLabelText('Cliente (opcional)'), 'customer-1')
    await user.click(submit)

    await screen.findByText('Borrador creado: order-1')
    const createCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
    const body = createCalls.map(([, init]) => JSON.parse(String(init?.body)))
    const keys = createCalls.map(
      ([, init]) => (init?.headers as Record<string, string>)['Idempotency-Key'],
    )
    expect(body.map((value) => value.customer_id)).toEqual(['customer-1', null, 'customer-1'])
    expect(keys[1]).not.toBe(keys[0])
    expect(keys[2]).not.toBe(keys[1])
    fetchMock.mockRestore()
  })

  it('filters drafts by dates and requests backend pages without showing sales or payments', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/orders?')) return Response.json([])
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.type(screen.getByLabelText('Desde'), '2026-01-02')
    await user.type(screen.getByLabelText('Hasta'), '2026-01-03')

    await waitFor(() => {
      const listCall = fetchMock.mock.calls.find(([url]) => String(url).includes('created_to='))
      expect(String(listCall?.[0])).toContain('status=draft')
      expect(String(listCall?.[0])).toContain('created_from=2026-01-02T00%3A00%3A00.000Z')
      expect(String(listCall?.[0])).toContain('created_to=2026-01-03T23%3A59%3A59.999Z')
      expect(String(listCall?.[0])).toContain('limit=50')
      expect(String(listCall?.[0])).toContain('offset=0')
    })
    expect(screen.queryByText(/venta confirmada|pagos/i)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled()
    fetchMock.mockRestore()
  })

  it.each([
    [401, 'Inicia sesión nuevamente'],
    [403, 'Acceso denegado: requiere rol de propietario global.'],
  ])('communicates authorization failure %s', async (status, message) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    vi.restoreAllMocks()
  })

  it('rejects zero or malformed decimal quantities without sending a request', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.clear(screen.getByLabelText(/Cantidad/))
    await user.type(screen.getByLabelText(/Cantidad/), '0')
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('mayor que cero'))
    const quantity = screen.getByLabelText(/Cantidad/)
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
    expect(document.getElementById(quantity.getAttribute('aria-describedby')!)).toHaveTextContent(
      'mayor que cero',
    )
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    vi.restoreAllMocks()
  })

  it('reuses the key for an identical retry after a network error and changes it with the payload', async () => {
    const user = userEvent.setup()
    let attempt = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (init?.method === 'POST') {
        attempt += 1
        if (attempt < 3) throw new TypeError('network error')
        return Response.json({ id: 'order-1' }, { status: 201 })
      }
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    const submit = screen.getByRole('button', { name: 'Crear borrador' })
    await user.click(submit)
    expect(await screen.findByRole('alert')).toHaveTextContent('network error')
    await user.click(submit)
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(2),
    )
    expect(screen.getByRole('alert')).toHaveTextContent('network error')
    await user.clear(screen.getByLabelText(/Cantidad/))
    await user.type(screen.getByLabelText(/Cantidad/), '2')
    await user.click(submit)
    await screen.findByText('Borrador creado: order-1')
    const postCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')
    const keys = postCalls.map(
      ([, init]) => (init?.headers as Record<string, string>)['Idempotency-Key'],
    )
    expect(keys[0]).toBeTruthy()
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[1])
    fetchMock.mockRestore()
  })

  it('edits a draft item quantity through the item PATCH contract without converting decimals', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/orders?'))
        return Response.json([
          {
            id: 'order-1',
            company_id: 'company-1',
            channel: 'pos',
            status: 'draft',
            created_by: 'user-1',
            created_at: '2026-01-01',
            items: [{ id: 'item-1', variant_id: 'variant-1', quantity: '1.25' }],
          },
        ])
      if (init?.method === 'PATCH')
        return Response.json({ id: 'item-1', variant_id: 'variant-1', quantity: '2.000001' })
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    const edit = await screen.findByRole('button', { name: /editar cantidad/i })
    await user.click(edit)
    const quantity = screen.getByLabelText('Cantidad para artículo variant-1')
    await user.clear(quantity)
    await user.type(quantity, '2.000001')
    await user.click(screen.getByRole('button', { name: 'Guardar cantidad' }))

    await screen.findByRole('status')
    const patchCall = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(patchCall?.[0]).toBe('/api/v1/orders/order-1/items/item-1')
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({ quantity: '2.000001' })
    expect(patchCall?.[1]?.headers).toEqual(
      expect.objectContaining({ 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/i) }),
    )
    expect(screen.getByText('variant-1: 2.000001')).toBeInTheDocument()
    expect(screen.getByText(/no son ventas/i)).toBeInTheDocument()
    fetchMock.mockRestore()
  })

  it('adds a decimal-text item to an existing draft with an idempotency key', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/orders?'))
        return Response.json([
          {
            id: 'order-1',
            company_id: 'company-1',
            channel: 'pos',
            status: 'draft',
            created_by: 'user-1',
            created_at: '2026-01-01',
            items: [],
          },
        ])
      if (init?.method === 'POST')
        return Response.json(
          { id: 'item-2', variant_id: 'variant-1', quantity: '1.250001' },
          { status: 201 },
        )
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.click(
      await screen.findByRole('button', { name: 'Agregar artículo al borrador order-1' }),
    )
    await user.selectOptions(
      await screen.findByLabelText('Variante para pedido order-1'),
      'variant-1',
    )
    await user.clear(screen.getByLabelText('Cantidad para pedido order-1'))
    await user.type(screen.getByLabelText('Cantidad para pedido order-1'), '1.250001')
    await user.click(screen.getByRole('button', { name: 'Agregar artículo' }))

    const addCall = fetchMock.mock.calls.find(
      ([url, init]) => String(url).endsWith('/orders/order-1/items') && init?.method === 'POST',
    )
    expect(JSON.parse(String(addCall?.[1]?.body))).toEqual({
      variant_id: 'variant-1',
      quantity: '1.250001',
    })
    expect(addCall?.[1]?.headers).toEqual(
      expect.objectContaining({ 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/i) }),
    )
    expect(await screen.findByText(/Artículo agregado/)).toBeInTheDocument()
    fetchMock.mockRestore()
  })

  it('reuses the edit key after failure and blocks duplicate submissions while saving', async () => {
    const user = userEvent.setup()
    let patchAttempts = 0
    let finishPatch: ((response: Response) => void) | undefined
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/orders?'))
        return Response.json([
          {
            id: 'order-1',
            company_id: 'company-1',
            channel: 'pos',
            status: 'draft',
            created_by: 'user-1',
            created_at: '2026-01-01',
            items: [{ id: 'item-1', variant_id: 'variant-1', quantity: '1.25' }],
          },
        ])
      if (init?.method === 'PATCH') {
        patchAttempts += 1
        if (patchAttempts === 1) throw new TypeError('network error')
        return new Promise<Response>((resolve) => {
          finishPatch = resolve
        })
      }
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.click(await screen.findByRole('button', { name: /editar cantidad/i }))
    const quantity = screen.getByLabelText('Cantidad para artículo variant-1')
    await user.clear(quantity)
    await user.type(quantity, '2.5')
    await user.click(screen.getByRole('button', { name: 'Guardar cantidad' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('network error')
    await user.click(screen.getByRole('button', { name: 'Guardar cantidad' }))
    const saveButton = screen.getByRole('button', { name: 'Guardando…' })
    await user.click(saveButton)
    expect(patchAttempts).toBe(2)
    const patchCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'PATCH')
    const keys = patchCalls.map(
      ([, init]) => (init?.headers as Record<string, string>)['Idempotency-Key'],
    )
    expect(keys[1]).toBe(keys[0])
    finishPatch?.(Response.json({ id: 'item-1', variant_id: 'variant-1', quantity: '2.5' }))
    await screen.findByText('variant-1: 2.5')
    fetchMock.mockRestore()
  })

  it('confirms removing a draft line, sends DELETE with retry key, and blocks the last line', async () => {
    const user = userEvent.setup()
    let deleteAttempts = 0
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Tienda' }])
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/orders?'))
        return Response.json([
          {
            id: 'order-1',
            company_id: 'company-1',
            channel: 'pos',
            status: 'draft',
            created_by: 'user-1',
            created_at: '2026-01-01',
            items: [
              { id: 'item-1', variant_id: 'variant-1', quantity: '1' },
              { id: 'item-2', variant_id: 'variant-2', quantity: '2' },
            ],
          },
        ])
      if (init?.method === 'DELETE') {
        deleteAttempts += 1
        if (deleteAttempts === 1) throw new TypeError('network error')
        return new Response(null, { status: 204 })
      }
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    await user.click(await screen.findByRole('button', { name: /quitar artículo variant-1/i }))
    const dialog = screen.getByRole('alertdialog')
    const trigger = screen.getByRole('button', { name: /quitar artículo variant-1/i })
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    expect(dialog).toHaveTextContent(/no confirma una venta/i)
    expect(dialog).toHaveTextContent(/modifica existencias o pagos/i)
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    expect(screen.getByRole('button', { name: 'Quitar línea' })).toHaveFocus()
    await user.keyboard('{Tab}')
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await user.click(trigger)
    await user.click(screen.getByRole('button', { name: 'Quitar línea' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('network error')
    await user.click(screen.getByRole('button', { name: /quitar artículo variant-1/i }))
    await user.click(screen.getByRole('button', { name: 'Quitar línea' }))
    const deleteCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'DELETE')
    expect(deleteCalls).toHaveLength(2)
    expect(deleteCalls[0][0]).toBe('/api/v1/orders/order-1/items/item-1')
    expect((deleteCalls[0][1]?.headers as Record<string, string>)['Idempotency-Key']).toBe(
      (deleteCalls[1][1]?.headers as Record<string, string>)['Idempotency-Key'],
    )
    expect(await screen.findByText(/Artículo quitado del borrador/)).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /quitar artículo variant-2/i }),
    ).not.toBeInTheDocument()
    fetchMock.mockRestore()
  })
})
