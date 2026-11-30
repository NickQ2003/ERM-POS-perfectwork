import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { AuthProvider } from '../auth/auth'
import { createAppRouter } from './router'
import { routes } from './routes'

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 })))
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('createAppRouter', () => {
  it('crea el router del navegador con el árbol de rutas compartido', () => {
    const router = createAppRouter()

    expect(router.routes.length).toBeGreaterThan(0)
  })
})

describe('enrutador de la consola', () => {
  it('muestra la portada en la raíz', async () => {
    renderAt('/')

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: /consola administrativa de perfectwork y supercupos/i,
      }),
    ).toBeInTheDocument()
  })

  it('redirige al login al entrar sin una sesión validada', async () => {
    renderAt('/app')

    expect(
      await screen.findByRole('heading', { level: 1, name: /iniciar sesión/i }),
    ).toBeInTheDocument()
  })

  it('renderiza la vista de página no encontrada para rutas desconocidas', async () => {
    renderAt('/ruta-inexistente')

    expect(
      await screen.findByRole('heading', { level: 1, name: /página no encontrada/i }),
    ).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: /volver al panel/i })).toHaveAttribute(
      'href',
      '/app',
    )
  })

  it('permite navegar desde la portada al login', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.click(screen.getByRole('link', { name: /iniciar sesión/i }))

    expect(
      await screen.findByRole('heading', { level: 1, name: /iniciar sesión/i }),
    ).toBeInTheDocument()
  })
})
