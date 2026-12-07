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
          new Response(
            JSON.stringify([
              { id: 'r1', name: 'operator', description: null },
              { id: 'ro', name: 'owner', description: null },
              { id: 'rd', name: 'owner_dev', description: null },
            ]),
            {
              status: 200,
            },
          ),
        )
      if (url.endsWith('/permissions/catalog'))
        return Promise.resolve(
          new Response(
            JSON.stringify([
              { id: 'p1', resource: 'orders', action: 'read', assignable: true },
              { id: 'p2', resource: 'identity', action: 'manage', assignable: false },
            ]),
            { status: 200 },
          ),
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
    await user.click(await screen.findByRole('tab', { name: 'Usuarios' }))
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
    expect(screen.getByLabelText('Rol obligatorio')).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Roles y permisos por servicio' }))
    expect(await screen.findByText('operator')).toBeInTheDocument()
    expect(screen.getByText('Solo el propietario')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Permisos de operator' }))
    expect(await screen.findByText(/Consultar pedidos — Todas las empresas/)).toBeInTheDocument()
    expect(
      fetchMock.mock.calls.some(([input]) =>
        String(input).includes('/roles/r1/permissions?limit=50&offset=0'),
      ),
    ).toBe(true)
    await user.click(screen.getByRole('tab', { name: 'Roles y permisos por servicio' }))
    const createRole = screen.getByRole('button', { name: 'Crear rol' })
    expect(createRole).toBeDisabled()
    await user.type(screen.getByLabelText('Nombre'), 'cash_viewer')
    await user.click(screen.getByLabelText('Consultar pedidos'))
    expect(createRole).toBeEnabled()
    await user.click(createRole)
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/roles') &&
          init?.method === 'POST' &&
          JSON.parse(String(init.body)).permission_ids.includes('p1'),
      ),
    ).toBe(true)
    await screen.findByText('Rol creado.')
    await user.clear(screen.getByLabelText('Nombre'))
    await user.type(screen.getByLabelText('Nombre'), 'pos_only')
    const noConsolePermissions = screen.getByLabelText(/Crear sin permisos de consola/)
    expect(screen.getByRole('button', { name: 'Crear rol' })).toBeDisabled()
    await user.click(noConsolePermissions)
    expect(screen.getByRole('button', { name: 'Crear rol' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Crear rol' }))
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/roles') &&
          init?.method === 'POST' &&
          JSON.stringify(JSON.parse(String(init.body)).permission_ids) === '[]',
      ),
    ).toBe(true)
    await user.click(screen.getByRole('tab', { name: 'Usuarios' }))
    expect(screen.getAllByRole('option', { name: 'operator' })).toHaveLength(2)
    const roleOptions = screen.getAllByRole('option').map((option) => option.textContent)
    expect(roleOptions).not.toContain('owner')
    expect(roleOptions).not.toContain('owner_dev')
    await user.type(screen.getByLabelText('Correo electrónico'), 'new@b.co')
    await user.type(
      document.querySelector<HTMLInputElement>('input[name="password"]')!,
      'a-secure-password',
    )
    await user.selectOptions(screen.getByLabelText('Rol obligatorio'), 'r1')
    await user.click(screen.getByRole('button', { name: 'Crear usuario' }))
    await screen.findByText('Usuario creado.')
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input).endsWith('/users') &&
          init?.method === 'POST' &&
          JSON.parse(String(init.body)).role_id === 'r1',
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
      if (url.endsWith('/permissions/catalog'))
        return Promise.resolve(new Response('[]', { status: 200 }))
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
    await userEvent.click(await screen.findByRole('tab', { name: 'Usuarios' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/inicia sesión/i)
    await userEvent.click(screen.getByRole('button', { name: /reintentar/i }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
  })
})
