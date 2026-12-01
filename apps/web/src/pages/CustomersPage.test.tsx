import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext, type AuthContextValue } from '../auth/auth-context'
import { CustomersPage } from './CustomersPage'

function renderPage(request: AuthContextValue['request']) {
  const value: AuthContextValue = {
    user: { id: 'user-1', email: 'owner@example.test' },
    token: 'token',
    loading: false,
    error: null,
    login: vi.fn(),
    logout: vi.fn(),
    request,
  }
  return render(
    <AuthContext.Provider value={value}>
      <CustomersPage />
    </AuthContext.Provider>,
  )
}

describe('CustomersPage', () => {
  it('loads, searches, creates, updates and confirms soft deletion using the customer API', async () => {
    const user = userEvent.setup()
    let items = [{ id: 'customer-1', name: 'Cliente real' }]
    const calls: Array<[string, RequestInit]> = []
    const request: AuthContextValue['request'] = async <T,>(
      path: string,
      init: RequestInit = {},
    ) => {
      calls.push([path, init])
      if (init.method === 'POST') items = [{ id: 'customer-2', name: 'Nuevo' }, ...items]
      if (init.method === 'PATCH') items = items.map((item) => ({ ...item, name: 'Renombrado' }))
      if (init.method === 'DELETE') items = []
      return (
        init.method === 'DELETE' ? null : { items, total: items.length, limit: 50, offset: 0 }
      ) as T
    }
    vi.stubGlobal(
      'confirm',
      vi.fn(() => true),
    )
    renderPage(request)

    expect(await screen.findByText('Cliente real')).toBeInTheDocument()
    expect(calls).toContainEqual(['/customers?limit=50&offset=0', expect.anything()])
    expect(
      screen.getByText(/aún no vincula clientes a pedidos ni implica pertenencia a empresas/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/no se solicitan datos fiscales/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText('Nombre', { selector: '#customer-search' }), 'Ana')
    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    await waitFor(() =>
      expect(calls.some(([path]) => path === '/customers?limit=50&offset=0&search=Ana')).toBe(true),
    )

    await user.type(screen.getByLabelText('Nombre', { selector: '#customer-name' }), 'Nuevo')
    await user.click(screen.getByRole('button', { name: 'Crear cliente' }))
    await waitFor(() =>
      expect(calls).toContainEqual([
        '/customers',
        expect.objectContaining({ method: 'POST', body: '{"name":"Nuevo"}' }),
      ]),
    )

    await user.click((await screen.findAllByRole('button', { name: 'Editar' }))[0])
    const nameField = screen.getByLabelText('Nombre', { selector: '#customer-name' })
    await user.clear(nameField)
    await user.type(nameField, 'Renombrado')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() =>
      expect(calls).toContainEqual([
        '/customers/customer-2',
        expect.objectContaining({ method: 'PATCH', body: '{"name":"Renombrado"}' }),
      ]),
    )

    await user.click((await screen.findAllByRole('button', { name: 'Dar de baja' }))[0])
    await waitFor(() =>
      expect(calls).toContainEqual([
        '/customers/customer-2',
        expect.objectContaining({ method: 'DELETE' }),
      ]),
    )
    expect(window.confirm).toHaveBeenCalled()
  })

  it('shows permission errors returned by the authenticated API client', async () => {
    renderPage(
      vi.fn().mockRejectedValue(new Error('Acceso denegado: requiere rol de propietario global.')),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent('Acceso denegado')
  })
})
