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

const products = { data: [{ id: 'product-1', name: 'Camisa' }] }
const variants = { data: [{ id: 'variant-1', sku: 'SKU-1', name: 'Azul' }] }
const owners = [{ id: 'party-1', display_name: 'Persona natural' }]
const locations = [{ id: 'location-1', name: 'Almacén central' }]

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
    await user.type(screen.getByLabelText(/cantidad/i), '3')
    await user.type(screen.getByLabelText('Motivo'), 'Venta')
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
    await user.type(screen.getByLabelText(/Cantidad/), '0')
    await user.type(screen.getByLabelText('Motivo'), 'Ajuste')
    await user.click(screen.getByRole('button', { name: 'Registrar' }))
    const quantity = screen.getByLabelText(/Cantidad/)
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
      if (url.includes('/catalog/products?')) return Response.json({ data: [] })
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
})
