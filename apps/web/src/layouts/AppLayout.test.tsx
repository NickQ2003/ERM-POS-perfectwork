import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../auth/auth'
import { routes } from '../app/routes'

const fetchMock = vi.fn()

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

async function signIn() {
  fetchMock
    .mockResolvedValueOnce(Response.json({ access_token: 'test-token', token_type: 'bearer' }))
    .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
  const user = userEvent.setup()
  renderAt('/app')
  await user.type(await screen.findByLabelText(/correo/i), 'a@example.com')
  await user.type(screen.getByLabelText(/contraseña/i), 'password')
  await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))
  await screen.findByRole('navigation', { name: /navegación principal/i })
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('AppLayout', () => {
  it('expone la navegación principal con los módulos de la consola tras validar sesión', async () => {
    await signIn()

    const navigation = screen.getByRole('navigation', { name: /navegación principal/i })
    expect(navigation).toBeInTheDocument()
    expect(navigation.querySelector('a[href="/app/inventario"]')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Punto de venta' })).toHaveAttribute('href', '/pos')
    expect(screen.queryByRole('link', { name: /ventas/i })).not.toBeInTheDocument()
  })

  it('marca como página actual el módulo de la ruta activa', async () => {
    await signIn()
    const inventoryLink = screen.getAllByRole('link', { name: 'Inventario' })[0]
    await userEvent.setup().click(inventoryLink)
    await screen.findByRole('heading', { level: 1, name: /inventario/i })

    expect(screen.getByRole('link', { name: /inventario/i })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: 'Inicio' })).not.toHaveAttribute('aria-current')
  })

  it('muestra la sesión validada y permite cerrarla', async () => {
    await signIn()

    expect(screen.getByText('a@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /cerrar sesión/i })).toBeInTheDocument()
  })
})
