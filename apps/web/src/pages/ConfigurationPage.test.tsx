import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../auth/auth'
import { useAuth } from '../auth/auth-context'
import { ConfigurationPage } from './ConfigurationPage'

function renderConfiguration(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  function LoginThenPage() {
    const { login } = useAuth()
    const [ready, setReady] = useState(false)
    return ready ? (
      <ConfigurationPage />
    ) : (
      <button onClick={async () => setReady(await login('admin@b.co', 'password'))}>Acceder</button>
    )
  }
  return render(
    <AuthProvider>
      <LoginThenPage />
    </AuthProvider>,
  )
}

describe('configuración global', () => {
  it('crea entidades con los schemas y refresca las listas sin datos de ejemplo', async () => {
    const user = userEvent.setup()
    const requests: { url: string; init?: RequestInit }[] = []
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      requests.push({ url, ...(init ? { init } : {}) })
      if (url.endsWith('/auth/login'))
        return Promise.resolve(Response.json({ access_token: 'token', token_type: 'bearer' }))
      if (url.endsWith('/auth/me'))
        return Promise.resolve(Response.json({ id: 'u1', email: 'admin@b.co' }))
      if (url.endsWith('/companies'))
        return Promise.resolve(Response.json([{ id: 'c1', name: 'Empresa' }]))
      if (url.includes('/inventory/owners'))
        return Promise.resolve(Response.json([{ id: 'o1', display_name: 'Ana' }]))
      if (url.includes('/inventory/locations'))
        return Promise.resolve(Response.json([{ id: 'l1', name: 'Sede' }]))
      if (url.includes('/entities/audit'))
        return Promise.resolve(Response.json({ items: [], total: 0, limit: 20, offset: 0 }))
      if (url.includes('/audit/operations'))
        return Promise.resolve(Response.json({ items: [], total: 0, limit: 20, offset: 0 }))
      return Promise.resolve(Response.json({ id: 'created' }, { status: 201 }))
    })
    renderConfiguration(fetchMock)
    await user.click(screen.getByRole('button', { name: 'Acceder' }))
    await screen.findAllByText('Empresa')
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Sede')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Auditoría de altas' })).toBeInTheDocument()
    expect(screen.getByText(/No es una auditoría global de cambios/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Eventos de operación' })).toBeInTheDocument()
    expect(
      screen.getByText(/borradores de pedidos y eventos de sesiones de caja/i),
    ).toBeInTheDocument()
    expect(
      requests.some((request) => request.url.includes('/entities/audit?limit=20&offset=0')),
    ).toBe(true)
    expect(
      requests.some((request) => request.url.includes('/audit/operations?limit=20&offset=0')),
    ).toBe(true)

    await user.type(screen.getByLabelText('Nombre de empresa'), 'Nueva compañía')
    await user.click(screen.getByRole('button', { name: 'Crear empresa' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) => request.url.endsWith('/companies') && request.init?.method === 'POST',
        ),
      ).toBe(true),
    )
    expect(
      JSON.parse(
        requests.find(
          (request) => request.url.endsWith('/companies') && request.init?.method === 'POST',
        )!.init!.body as string,
      ),
    ).toEqual({ name: 'Nueva compañía' })

    await user.type(screen.getByLabelText('Nombre de persona natural'), 'María López')
    await user.click(screen.getByRole('button', { name: 'Crear persona natural' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) => request.url.endsWith('/owners') && request.init?.method === 'POST',
        ),
      ).toBe(true),
    )
    expect(
      JSON.parse(
        requests.find(
          (request) => request.url.endsWith('/owners') && request.init?.method === 'POST',
        )!.init!.body as string,
      ),
    ).toEqual({ display_name: 'María López' })

    await user.type(screen.getByLabelText('Nombre de ubicación'), 'Bodega centro')
    await user.click(screen.getByRole('button', { name: 'Crear ubicación' }))
    await waitFor(() =>
      expect(
        requests.some(
          (request) => request.url.endsWith('/locations') && request.init?.method === 'POST',
        ),
      ).toBe(true),
    )
    expect(
      JSON.parse(
        requests.find(
          (request) => request.url.endsWith('/locations') && request.init?.method === 'POST',
        )!.init!.body as string,
      ),
    ).toEqual({ name: 'Bodega centro' })
    expect(screen.getByText(/titular del inventario es independiente/i)).toBeInTheDocument()
    expect(screen.queryByLabelText(/fiscal|dirección/i)).not.toBeInTheDocument()
  })

  it('filtra y pagina eventos de operación usando únicamente los campos del contrato', async () => {
    const user = userEvent.setup()
    const requests: string[] = []
    const event = {
      id: 'event-1',
      action: 'order.draft_created',
      actor_id: 'actor-1',
      resource_type: 'order_draft',
      resource_id: 'resource-1',
      company_id: 'company-1',
      occurred_at: '2026-01-02T12:00:00Z',
    }
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      requests.push(url)
      if (url.endsWith('/auth/login'))
        return Promise.resolve(Response.json({ access_token: 'token', token_type: 'bearer' }))
      if (url.endsWith('/auth/me'))
        return Promise.resolve(Response.json({ id: 'u1', email: 'admin@b.co' }))
      if (url.endsWith('/companies')) return Promise.resolve(Response.json([]))
      if (url.includes('/inventory/owners') || url.includes('/inventory/locations'))
        return Promise.resolve(Response.json([]))
      if (url.includes('/audit/operations'))
        return Promise.resolve(Response.json({ items: [event], total: 21, limit: 20, offset: 0 }))
      if (url.includes('/entities/audit'))
        return Promise.resolve(Response.json({ items: [], total: 0, limit: 20, offset: 0 }))
      return Promise.resolve(Response.json({}))
    })
    renderConfiguration(fetchMock)
    await user.click(screen.getByRole('button', { name: 'Acceder' }))
    expect(await screen.findByText('order.draft_created')).toBeInTheDocument()
    expect(screen.getByText('order_draft')).toBeInTheDocument()
    const operationsSection = screen.getByRole('region', { name: 'Eventos de operación' })
    expect(
      within(operationsSection)
        .getAllByRole('columnheader')
        .map((header) => header.textContent),
    ).toEqual([
      'Fecha',
      'Acción',
      'Tipo de recurso',
      'ID de recurso',
      'ID de empresa',
      'ID de actor',
    ])

    await user.type(within(operationsSection).getByLabelText('Acción'), 'order.draft_created')
    await user.type(within(operationsSection).getByLabelText('ID de empresa'), 'company-1')
    await user.type(within(operationsSection).getByLabelText('ID de actor'), 'actor-1')
    await user.click(
      within(operationsSection).getByRole('button', { name: 'Aplicar filtros de operación' }),
    )
    await waitFor(() =>
      expect(requests.some((url) => url.includes('action=order.draft_created'))).toBe(true),
    )
    const filteredUrl = requests.find((url) => url.includes('action=order.draft_created'))!
    expect(filteredUrl).toContain('company_id=company-1')
    expect(filteredUrl).toContain('actor_id=actor-1')

    await user.click(
      within(operationsSection).getByRole('button', { name: 'Siguiente página de eventos' }),
    )
    await waitFor(() => expect(requests.some((url) => url.includes('offset=20'))).toBe(true))
  })

  it.each([
    [401, /sesión venció/i],
    [403, /propietario global/i],
  ])('explica acceso denegado por estado %i', async (status, message) => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/login'))
        return Promise.resolve(Response.json({ access_token: 'token', token_type: 'bearer' }))
      if (url.endsWith('/auth/me'))
        return Promise.resolve(Response.json({ id: 'u1', email: 'admin@b.co' }))
      if (url.includes('/entities/audit')) return Promise.resolve(new Response('{}', { status }))
      return Promise.resolve(new Response('{}', { status }))
    })
    renderConfiguration(fetchMock)
    await userEvent.click(screen.getByRole('button', { name: 'Acceder' }))
    await waitFor(() =>
      expect(screen.getAllByRole('alert').some((alert) => alert.textContent?.match(message))).toBe(
        true,
      ),
    )
  })
})
