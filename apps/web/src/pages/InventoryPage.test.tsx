import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { InventoryPage } from './InventoryPage'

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
      <InventoryPage />
    </AuthContext.Provider>,
  )
}

const products = { data: [{ id: 'product-1', name: 'Camisa' }], total: 1, page: 1, page_size: 100 }
const variants = {
  data: [{ id: 'variant-1', sku: 'SKU-1', name: 'Azul' }],
  total: 1,
  page: 1,
  page_size: 100,
}
const owners = [{ id: 'party-1', display_name: 'Persona natural' }]
const locations = [
  { id: 'location-1', name: 'Almacén central' },
  { id: 'location-2', name: 'Almacén secundario' },
]

describe('InventoryPage', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('usa token en memoria y nunca deduce reservado o disponible cuando el API devuelve null', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '8', reserved: null, available: null })
      if (url.includes('/inventory/kardex')) return Response.json([])
      throw new Error(`Unexpected ${url}`)
    })
    const user = userEvent.setup()
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.click(screen.getByRole('button', { name: 'Consultar stock' }))

    expect(await screen.findAllByText('Desconocido (no disponible)')).toHaveLength(2)
    expect(screen.getAllByText('Desconocido (no disponible)')).toHaveLength(2)
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/catalog/products?'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer memory-token' }),
      }),
    )
  })

  it('pagina el kardex con offset y borra los resultados al cambiar filtros', async () => {
    const user = userEvent.setup()
    const calls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '8', reserved: null, available: null })
      if (url.includes('/inventory/kardex')) {
        calls.push(url)
        const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'))
        return Response.json(
          Array.from({ length: offset === 0 ? 100 : 1 }, (_, index) => ({
            id: `movement-${offset + index}`,
            movement_type: 'receipt',
            quantity: '1',
            balance_after: '8',
            reason: `Movimiento ${offset + index}`,
            created_at: '2026-11-30T12:00:00Z',
          })),
        )
      }
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.click(screen.getByRole('button', { name: 'Consultar stock' }))

    expect(await screen.findByText('Movimiento 0')).toBeInTheDocument()
    expect(calls[0]).toContain('offset=0')
    expect(screen.getAllByText('30 nov 2026, 12:00')).toHaveLength(100)
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByText('Movimiento 100')).toBeInTheDocument()
    expect(calls[1]).toContain('offset=100')
    expect(screen.getByRole('button', { name: 'Anterior kardex' })).toBeEnabled()
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-2')
    expect(screen.queryByText('Movimiento 100')).not.toBeInTheDocument()
  })

  it('ignora una respuesta tardía de la selección anterior y finaliza la carga', async () => {
    const user = userEvent.setup()
    let finishOldKardex!: (response: Response) => void
    let oldKardexStarted!: () => void
    const oldStarted = new Promise<void>((resolve) => {
      oldKardexStarted = resolve
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/availability'))
        return Response.json({
          physical: url.includes('location-1') ? '11' : '22',
          reserved: null,
          available: null,
        })
      if (url.includes('/inventory/kardex')) {
        if (url.includes('location-1')) {
          oldKardexStarted()
          return new Promise<Response>((resolve) => {
            finishOldKardex = resolve
          })
        }
        return Response.json([
          {
            id: 'new-movement',
            movement_type: 'receipt',
            quantity: '1',
            balance_after: '22',
            reason: 'Selección nueva',
            created_at: '2026-11-30T12:00:00Z',
          },
        ])
      }
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.click(screen.getByRole('button', { name: 'Consultar stock' }))
    await oldStarted
    expect(screen.getByText('Cargando inventario…')).toHaveAttribute('aria-busy', 'true')

    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-2')
    await user.click(screen.getByRole('button', { name: 'Consultar stock' }))
    expect(await screen.findByText('Selección nueva')).toBeInTheDocument()
    expect(screen.getAllByText('22')).toHaveLength(2)

    finishOldKardex(
      Response.json([
        {
          id: 'old-movement',
          movement_type: 'receipt',
          quantity: '1',
          balance_after: '11',
          reason: 'Selección anterior',
          created_at: '2026-11-30T12:00:00Z',
        },
      ]),
    )
    await waitFor(() => expect(screen.queryByText('Cargando inventario…')).not.toBeInTheDocument())
    expect(screen.getByText('Selección nueva')).toBeInTheDocument()
    expect(screen.queryByText('Selección anterior')).not.toBeInTheDocument()
    expect(screen.getAllByText('22')).toHaveLength(2)
    expect(screen.queryByText('11')).not.toBeInTheDocument()
  })

  it('limpia resultados si falla la carga de la página siguiente y termina la carga', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '8', reserved: null, available: null })
      if (url.includes('/inventory/kardex')) {
        const offset = new URL(url, 'http://localhost').searchParams.get('offset')
        return offset === '100'
          ? new Response('{}', { status: 503 })
          : Response.json(
              Array.from({ length: 100 }, (_, index) => ({
                id: `movement-${index}`,
                movement_type: 'receipt',
                quantity: '1',
                balance_after: '8',
                reason: `Página inicial ${index}`,
                created_at: '2026-11-30T12:00:00Z',
              })),
            )
      }
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.click(screen.getByRole('button', { name: 'Consultar stock' }))
    expect(await screen.findByText('Página inicial 0')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('(503)')
    expect(screen.queryByText('Página inicial 0')).not.toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Cargando inventario…')).not.toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Anterior kardex' })).not.toBeInTheDocument()
  })

  it('crea un UUID de idempotencia y lo conserva en el reintento', async () => {
    const user = userEvent.setup()
    let calls = 0
    let failedPayload = ''
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/movements')) {
        calls += 1
        const body = String(init?.body)
        if (!failedPayload) failedPayload = body
        else expect(body).toBe(failedPayload)
        return calls === 1
          ? new Response('{}', { status: 503 })
          : Response.json({ id: 'movement-1' }, { status: 201 })
      }
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '2', reserved: null, available: null })
      if (url.includes('/inventory/kardex')) return Response.json([])
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.selectOptions(screen.getByLabelText('Tipo'), 'issue')
    await user.type(screen.getByRole('spinbutton', { name: 'Cantidad (no cero)' }), '3')
    await user.type(screen.getByLabelText('Motivo del movimiento'), 'Venta')
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    await user.click(await screen.findByRole('button', { name: 'Reintentar' }))
    await waitFor(() => expect(calls).toBe(2))
    const payload = JSON.parse(failedPayload) as { idempotency_key: string; quantity: string }
    expect(payload.idempotency_key).toMatch(/^[0-9a-f-]{36}$/i)
    expect(payload.quantity).toBe('-3')
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/inventory/movements'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer memory-token' }),
      }),
    )
  })

  it('crea una reserva decimal con referencia explícita y permite liberarla completa', async () => {
    const user = userEvent.setup()
    const reservationCalls: Array<{ url: string; body: string }> = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/reservations')) {
        if (!init?.method) {
          return Response.json([
            {
              id: 'existing-reservation',
              owner_party_id: 'party-1',
              variant_id: 'variant-1',
              location_id: 'location-1',
              quantity: '2.5',
              status: 'active',
              created_at: '2026-11-30T12:00:00Z',
              released_at: null,
            },
          ])
        }
        const body = String(init?.body)
        reservationCalls.push({ url, body })
        if (url.includes('/release'))
          return Response.json({
            ...JSON.parse(body),
            ...JSON.parse(reservationCalls[0].body),
            id: 'reservation-1',
            status: 'released',
            released_at: '2026-12-01T12:00:00Z',
          })
        return Response.json(
          {
            ...JSON.parse(body),
            id: 'reservation-1',
            status: 'active',
            created_at: '2026-12-01T12:00:00Z',
            released_at: null,
          },
          { status: 201 },
        )
      }
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '8', reserved: '1.250000', available: '6.750000' })
      if (url.includes('/inventory/kardex')) return Response.json([])
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.type(screen.getByLabelText('Cantidad a reservar'), '1.25')
    await user.type(screen.getByLabelText(/Referencia/), 'orden-texto')
    await user.type(screen.getByLabelText('Motivo de la reserva'), 'Preparación')
    await user.click(screen.getByRole('button', { name: 'Reservar inventario' }))

    expect(await screen.findByRole('heading', { name: 'Reserva activa' })).toBeInTheDocument()
    const created = JSON.parse(reservationCalls[0].body) as Record<string, string>
    expect(created).toMatchObject({
      owner_party_id: 'party-1',
      variant_id: 'variant-1',
      location_id: 'location-1',
      quantity: '1.25',
      reference: 'orden-texto',
      reason: 'Preparación',
    })
    expect(created.idempotency_key).toMatch(/^[0-9a-f-]{36}$/i)
    expect(screen.getByText(/no vincula la reserva a un pedido/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Liberar cantidad completa' }))
    expect(await screen.findByRole('heading', { name: 'Reserva liberada' })).toBeInTheDocument()
    expect(reservationCalls[1].url).toContain('/inventory/reservations/reservation-1/release')
    expect(JSON.parse(reservationCalls[1].body).idempotency_key).toMatch(/^[0-9a-f-]{36}$/i)
    expect(
      screen.queryByRole('button', { name: 'Liberar cantidad completa' }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('server-secret-key')).not.toBeInTheDocument()
  })

  it('consulta reservas activas por owner, variant y location y permite liberar una existente', async () => {
    const user = userEvent.setup()
    let releaseBody = ''
    const requests: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/variants?')) return Response.json(variants)
      if (url.includes('/inventory/reservations')) {
        requests.push(url)
        if (init?.method === 'POST') {
          releaseBody = String(init.body)
          return Response.json({ id: 'persisted-1', status: 'released' })
        }
        return Response.json([
          {
            id: 'persisted-1',
            owner_party_id: 'party-1',
            variant_id: 'variant-1',
            location_id: 'location-1',
            quantity: '4',
            status: 'active',
            created_at: '2026-12-01T00:00:00Z',
            released_at: null,
          },
        ])
      }
      if (url.includes('/inventory/availability'))
        return Response.json({ physical: '8', reserved: '4', available: '4' })
      if (url.includes('/inventory/kardex')) return Response.json([])
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')

    const listCall = await waitFor(() => {
      const call = requests.find((url) =>
        new URL(url, 'http://localhost').searchParams.has('status'),
      )
      expect(call).toBeDefined()
      return call!
    })
    const search = new URL(listCall, 'http://localhost').searchParams
    expect(Object.fromEntries(search)).toEqual({
      owner_party_id: 'party-1',
      variant_id: 'variant-1',
      location_id: 'location-1',
      status: 'active',
      limit: '100',
      offset: '0',
    })
    expect(await screen.findByText('4')).toBeInTheDocument()
    expect(screen.queryByText('not-for-display')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Liberar' }))
    await waitFor(() =>
      expect(requests.some((url) => url.includes('/persisted-1/release'))).toBe(true),
    )
    expect(JSON.parse(releaseBody).idempotency_key).toMatch(/^[0-9a-f-]{36}$/i)
  })

  it('rechaza cero en el campo cantidad sin enviar el movimiento', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/catalog/products?')) return Response.json(products)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/variants?')) return Response.json(variants)
      return Response.json([])
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Propietario'), 'party-1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'location-1')
    await user.selectOptions(screen.getByLabelText('Producto'), 'product-1')
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    await user.type(screen.getByRole('spinbutton', { name: 'Cantidad (no cero)' }), '0')
    await user.type(screen.getByLabelText('Motivo del movimiento'), 'Ajuste')
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const quantity = screen.getByRole('spinbutton', { name: 'Cantidad (no cero)' })
    expect(quantity).toHaveAttribute('aria-invalid', 'true')
    expect(document.getElementById(quantity.getAttribute('aria-describedby')!)).toHaveTextContent(
      'distinta de cero',
    )
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/inventory/movements'))).toBe(
      false,
    )
  })

  it('explica respuestas 401 y 403', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(/propietario global/i)
  })

  it('carga las páginas de propietarios y ubicaciones y presenta listas vacías', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) {
        return url.includes('offset=0') ? Response.json(owners) : Response.json([])
      }
      if (url.includes('/inventory/locations?')) return Response.json([])
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [], total: 0, page: 1, page_size: 100 })
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()

    expect(await screen.findByRole('option', { name: 'Persona natural' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'No hay ubicaciones disponibles' })).toBeDisabled()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/inventory/owners?limit=100&offset=0'),
      expect.anything(),
    )
  })

  it('carga todas las páginas de productos y variantes según total', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?')) {
        const page = new URL(url, 'http://localhost').searchParams.get('page')
        return page === '1'
          ? Response.json({
              data: [{ id: 'p1', name: 'Primero' }],
              total: 2,
              page: 1,
              page_size: 1,
            })
          : Response.json({
              data: [{ id: 'p2', name: 'Segundo' }],
              total: 2,
              page: 2,
              page_size: 1,
            })
      }
      if (url.includes('/variants?')) {
        const page = new URL(url, 'http://localhost').searchParams.get('page')
        return page === '1'
          ? Response.json({
              data: [{ id: 'v1', sku: 'SKU-1', name: 'Uno' }],
              total: 2,
              page: 1,
              page_size: 1,
            })
          : Response.json({
              data: [{ id: 'v2', sku: 'SKU-2', name: 'Dos' }],
              total: 2,
              page: 2,
              page_size: 1,
            })
      }
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Producto'), 'p2')
    expect(await screen.findByRole('option', { name: 'SKU-2 — Dos' })).toBeInTheDocument()
  })

  it('ignora páginas de variantes que llegan tarde tras cambiar de producto', async () => {
    const user = userEvent.setup()
    let finishOld!: (response: Response) => void
    let oldStarted!: () => void
    const started = new Promise<void>((resolve) => {
      oldStarted = resolve
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/inventory/owners?')) return Response.json(owners)
      if (url.includes('/inventory/locations?')) return Response.json(locations)
      if (url.includes('/catalog/products?'))
        return Response.json({
          data: [
            { id: 'p1', name: 'Uno' },
            { id: 'p2', name: 'Dos' },
          ],
          total: 2,
          page: 1,
          page_size: 100,
        })
      if (url.includes('/variants?')) {
        if (url.includes('/p1/')) {
          oldStarted()
          return new Promise<Response>((resolve) => {
            finishOld = resolve
          })
        }
        return Response.json({
          data: [{ id: 'v2', sku: 'SKU-2', name: 'Dos' }],
          total: 1,
          page: 1,
          page_size: 100,
        })
      }
      throw new Error(`Unexpected ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Producto'), 'p1')
    await started
    await user.selectOptions(screen.getByLabelText('Producto'), 'p2')
    expect(await screen.findByRole('option', { name: 'SKU-2 — Dos' })).toBeInTheDocument()
    finishOld(
      Response.json({
        data: [{ id: 'v1', sku: 'SKU-1', name: 'Uno' }],
        total: 1,
        page: 1,
        page_size: 100,
      }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: 'SKU-1 — Uno' })).not.toBeInTheDocument(),
    )
  })
})
