import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../auth/auth'
import { useAuth } from '../auth/auth-context'
import { PosAdminPage } from './PosAdminPage'

function renderPage(fetchMock: ReturnType<typeof vi.fn>) {
  vi.stubGlobal('fetch', fetchMock)
  function LoggedIn() {
    const { login } = useAuth()
    const [ready, setReady] = useState(false)
    return ready ? (
      <PosAdminPage />
    ) : (
      <button onClick={async () => setReady(await login('admin@b.co', 'password'))}>Acceder</button>
    )
  }
  return render(
    <AuthProvider>
      <LoggedIn />
    </AuthProvider>,
  )
}

describe('administración de sedes POS', () => {
  it('carga sedes, asignaciones y permite configurar alcance de inventario', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = []
    let configured = false
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      calls.push({ url, init })
      if (url.endsWith('/auth/login'))
        return Promise.resolve(Response.json({ access_token: 'token', token_type: 'bearer' }))
      if (url.endsWith('/auth/me'))
        return Promise.resolve(Response.json({ id: 'u1', email: 'admin@b.co' }))
      if (url.endsWith('/pos/admin/sites'))
        return Promise.resolve(
          Response.json([
            { id: 's1', name: 'Centro', company: { id: 'c1', name: 'Empresa' }, is_active: true },
          ]),
        )
      if (url.endsWith('/companies'))
        return Promise.resolve(Response.json([{ id: 'c1', name: 'Empresa' }]))
      if (url.endsWith('/users'))
        return Promise.resolve(Response.json([{ id: 'u2', email: 'caja@b.co' }]))
      if (url.endsWith('/inventory/owners'))
        return Promise.resolve(Response.json([{ id: 'o1', display_name: 'Ana' }]))
      if (url.endsWith('/inventory/locations'))
        return Promise.resolve(Response.json([{ id: 'l1', name: 'Centro' }]))
      if (url.endsWith('/pos/sites/s1/assignments'))
        return Promise.resolve(
          Response.json([
            {
              id: 'a1',
              user_id: 'u2',
              email: 'caja@b.co',
              site_id: 's1',
              profile: 'cajero',
              is_active: true,
            },
          ]),
        )
      if (url.endsWith('/stock-scope')) {
        if (init?.method === 'PUT') configured = true
        return Promise.resolve(
          Response.json({
            site_id: 's1',
            owner_party_id: configured ? 'o1' : null,
            location_id: configured ? 'l1' : null,
          }),
        )
      }
      return Promise.resolve(
        Response.json({ site_id: 's1', owner_party_id: 'o1', location_id: 'l1' }, { status: 201 }),
      )
    })
    const user = userEvent.setup()
    renderPage(fetchMock)
    await user.click(screen.getByRole('button', { name: 'Acceder' }))
    expect(await screen.findByRole('heading', { name: 'Sedes POS' })).toBeInTheDocument()
    expect(await screen.findByText('caja@b.co — cajero — Activa')).toBeInTheDocument()
    expect(
      screen.getByText('Esta sede aún no tiene alcance de inventario configurado.'),
    ).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Titular natural'), 'o1')
    await user.selectOptions(screen.getByLabelText('Ubicación'), 'l1')
    await user.click(screen.getByRole('button', { name: 'Guardar alcance' }))
    await waitFor(() =>
      expect(
        calls.some(
          ({ url, init }) =>
            url.endsWith('/pos/inventory/sites/s1/stock-scope') &&
            init?.method === 'PUT' &&
            JSON.parse(init.body as string).owner_party_id === 'o1',
        ),
      ).toBe(true),
    )
    expect(await screen.findByText('Alcance de inventario guardado.')).toBeInTheDocument()
  })
})
