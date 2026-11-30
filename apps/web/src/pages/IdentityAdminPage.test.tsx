import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../auth/auth'
import { useAuth } from '../auth/auth-context'
import { IdentityAdminPage } from './IdentityAdminPage'

describe('administración de identidad', () => {
  it('consume usuarios y roles con el token de memoria y no expone secretos', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      void init
      const url = String(input)
      if (url.endsWith('/auth/login'))
        return Promise.resolve(
          new Response(JSON.stringify({ access_token: 'test-token', token_type: 'bearer' }), {
            status: 200,
          }),
        )
      if (url.endsWith('/auth/me'))
        return Promise.resolve(
          new Response(JSON.stringify({ id: 'u1', email: 'admin@b.co' }), { status: 200 }),
        )
      if (url.endsWith('/users'))
        return Promise.resolve(
          new Response(JSON.stringify([{ id: 'u1', email: 'a@b.co' }]), { status: 200 }),
        )
      if (url.endsWith('/roles'))
        return Promise.resolve(
          new Response(JSON.stringify([{ id: 'r1', name: 'operator', description: null }]), {
            status: 200,
          }),
        )
      if (url.includes('/users/u1/roles'))
        return Promise.resolve(
          new Response(JSON.stringify({ items: [], total: 0, limit: 50, offset: 0 }), {
            status: 200,
          }),
        )
      if (url.includes('/roles/r1/permissions'))
        return Promise.resolve(
          new Response(
            JSON.stringify({
              items: [
                {
                  id: 'g1',
                  role_id: 'r1',
                  permission_id: 'p1',
                  resource: 'orders',
                  action: 'read',
                  scope_type: 'global',
                },
              ],
              total: 1,
              limit: 50,
              offset: 0,
            }),
            { status: 200 },
          ),
        )
      return Promise.resolve(new Response('{}', { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)

    function LoginThenPage() {
      const { login } = useAuth()
      const [ready, setReady] = useState(false)
      return (
        <>
          <button onClick={async () => setReady(await login('admin@b.co', 'password'))}>
            Acceder
          </button>
          {ready && <IdentityAdminPage />}
        </>
      )
    }
    render(
      <AuthProvider>
        <LoginThenPage />
      </AuthProvider>,
    )
    await user.click(screen.getByRole('button', { name: 'Acceder' }))
    await screen.findByText('a@b.co')
    expect(fetchMock.mock.calls[2][1]).toMatchObject({
      headers: { Authorization: 'Bearer test-token' },
    })
    expect(screen.queryByText(/password_hash|access_token|secret/i)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /asignaciones de a@b.co/i }))
    expect(await screen.findByText('No hay asignaciones para mostrar.')).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/users/u1/roles?limit=50&offset=0'),
      ),
    ).toBe(true)
    await user.click(screen.getByRole('tab', { name: 'Roles' }))
    expect(await screen.findByText('operator')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Permisos de operator' }))
    expect(await screen.findByText(/orders:read/)).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/roles/r1/permissions?limit=50&offset=0'),
      ),
    ).toBe(true)
  })

  it('explica errores 401 y 403 sin intentar autorizar en el cliente', async () => {
    let userRequests = 0
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/auth/login'))
        return Promise.resolve(
          new Response(JSON.stringify({ access_token: 'test-token', token_type: 'bearer' }), {
            status: 200,
          }),
        )
      if (url.endsWith('/auth/me'))
        return Promise.resolve(
          new Response(JSON.stringify({ id: 'u1', email: 'admin@b.co' }), { status: 200 }),
        )
      if (url.endsWith('/roles')) return Promise.resolve(new Response('[]', { status: 200 }))
      userRequests += 1
      return Promise.resolve(new Response('{}', { status: userRequests === 1 ? 401 : 403 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    function LoginThenPage() {
      const { login } = useAuth()
      const [ready, setReady] = useState(false)
      return (
        <>
          <button onClick={async () => setReady(await login('admin@b.co', 'password'))}>
            Acceder
          </button>
          {ready && <IdentityAdminPage />}
        </>
      )
    }
    render(
      <AuthProvider>
        <LoginThenPage />
      </AuthProvider>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Acceder' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/sesión venció/i)
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Acceder' }))
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }))
    expect(await screen.findByText(/acceso denegado/i)).toBeInTheDocument()
  })
})
