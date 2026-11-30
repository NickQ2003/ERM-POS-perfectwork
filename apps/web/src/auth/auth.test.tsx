import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AuthProvider, ProtectedRoute } from './auth'
import { useAuth } from './auth-context'
import { routes } from '../app/routes'
import { LoginPage } from '../pages/LoginPage'

const fetchMock = vi.fn()

function RequestProbe() {
  const { request, logout, token, user, login, error } = useAuth()
  return (
    <>
      <input aria-label="Correo de prueba" defaultValue="a@example.com" />
      <input aria-label="Clave de prueba" defaultValue="password" />
      <button onClick={() => void login('a@example.com', 'password')}>Login A</button>
      <button onClick={() => void login('b@example.com', 'password')}>Login B</button>
      <button onClick={() => void request('/protected').catch(() => undefined)}>Consultar</button>
      <button onClick={() => void logout()}>Salir manual</button>
      <output aria-label="token">{token}</output>
      <output aria-label="usuario">{user?.email}</output>
      <output aria-label="error">{error}</output>
    </>
  )
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

function renderAuthHarness() {
  const router = createMemoryRouter(
    [
      {
        path: '/login',
        element: <LoginPage />,
      },
      {
        path: '/app',
        element: <RequestProbe />,
      },
    ],
    { initialEntries: ['/app'] },
  )
  return render(
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

describe('autenticación', () => {
  it('envía credenciales reales, verifica /me y permite cerrar sesión', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'secret',
          token_type: 'bearer',
          expires_at: '2030-01-01T00:00:00Z',
          user: { id: '1', email: 'a@example.com' },
        }),
      )
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))

    const user = userEvent.setup()
    renderAt('/app')

    expect(await screen.findByRole('heading', { name: /iniciar sesión/i })).toBeInTheDocument()
    await user.type(screen.getByLabelText(/correo/i), 'a@example.com')
    await user.type(screen.getByLabelText(/contraseña/i), 'password')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))

    expect(await screen.findByRole('heading', { name: /panel/i })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/v1/auth/login',
      expect.objectContaining({ method: 'POST' }),
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/v1/auth/me',
      expect.objectContaining({ headers: { Authorization: 'Bearer secret' } }),
    )

    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(await screen.findByRole('heading', { name: /iniciar sesión/i })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/v1/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('no abre rutas protegidas si /me rechaza el token', async () => {
    fetchMock
      .mockResolvedValueOnce(
        Response.json({
          access_token: 'bad',
          token_type: 'bearer',
          expires_at: '2030-01-01T00:00:00Z',
          user: { id: '1', email: 'a@example.com' },
        }),
      )
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(screen.getByLabelText(/correo/i), 'a@example.com')
    await user.type(screen.getByLabelText(/contraseña/i), 'password')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('heading', { name: /panel/i })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('muestra errores del login sin conceder acceso', async () => {
    fetchMock.mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(screen.getByLabelText(/correo/i), 'bad@example.com')
    await user.type(screen.getByLabelText(/contraseña/i), 'wrong')
    await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /panel/i })).not.toBeInTheDocument()
  })

  it.each([
    { status: 401, redirects: true },
    { status: 403, redirects: false },
  ])(
    'maneja $status sin confundir permisos con expiración de sesión',
    async ({ status, redirects }) => {
      fetchMock
        .mockResolvedValueOnce(Response.json({ access_token: 'secret', token_type: 'bearer' }))
        .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
        .mockResolvedValueOnce(new Response(null, { status }))
      const router = createMemoryRouter(
        [
          { path: '/login', element: <LoginPage /> },
          {
            element: <ProtectedRoute />,
            children: [
              {
                path: '/app',
                element: (
                  <>
                    <h1>Panel</h1>
                    <RequestProbe />
                  </>
                ),
              },
            ],
          },
        ],
        { initialEntries: ['/app'] },
      )
      const user = userEvent.setup()
      render(
        <AuthProvider>
          <RouterProvider router={router} />
        </AuthProvider>,
      )
      await user.type(await screen.findByLabelText(/correo/i), 'a@example.com')
      await user.type(screen.getByLabelText(/contraseña/i), 'password')
      await user.click(screen.getByRole('button', { name: /iniciar sesión/i }))
      await user.click(await screen.findByRole('button', { name: 'Consultar' }))
      if (redirects) {
        expect(await screen.findByRole('heading', { name: /iniciar sesión/i })).toBeInTheDocument()
        expect(fetchMock).toHaveBeenCalledTimes(3)
      } else {
        expect(await screen.findByRole('heading', { name: 'Panel' })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: /iniciar sesión/i })).not.toBeInTheDocument()
      }
    },
  )

  it('cierra localmente y advierte si el logout remoto falla', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'secret', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
    const user = userEvent.setup()
    renderAuthHarness()
    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await user.click(screen.getByRole('button', { name: 'Salir manual' }))
    await waitFor(() => expect(screen.getByLabelText('token')).toBeEmptyDOMElement())
    expect(screen.getByLabelText('error')).toHaveTextContent(/no se pudo confirmar la revocación/i)
  })

  it('limpia el estado y el token de requests tras un login fallido luego de uno exitoso', async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'secret', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
    const user = userEvent.setup()
    renderAuthHarness()

    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await waitFor(() => expect(screen.getByLabelText('token')).toHaveTextContent('secret'))
    await user.click(screen.getByRole('button', { name: 'Login B' }))
    await waitFor(() => expect(screen.getByLabelText('token')).toBeEmptyDOMElement())
    expect(screen.getByLabelText('usuario')).toBeEmptyDOMElement()
    await user.click(screen.getByRole('button', { name: 'Consultar' }))

    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(screen.getByLabelText('error')).toHaveTextContent(/401/)
  })

  it('ignora un 401 tardío de una sesión anterior', async () => {
    const oldResponse = deferred<Response>()
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'A', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockReturnValueOnce(oldResponse.promise)
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ access_token: 'B', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '2', email: 'b@example.com' }))
    const user = userEvent.setup()
    renderAuthHarness()
    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await user.click(await screen.findByRole('button', { name: 'Consultar' }))
    await user.click(screen.getByRole('button', { name: 'Salir manual' }))
    await user.click(screen.getByRole('button', { name: 'Login B' }))
    oldResponse.resolve(new Response(null, { status: 401 }))
    await waitFor(() => expect(screen.getByText('B')).toBeInTheDocument())
  })

  it('un logout anterior no borra un login nuevo al terminar', async () => {
    const logoutResponse = deferred<Response>()
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'A', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockReturnValueOnce(logoutResponse.promise)
      .mockResolvedValueOnce(Response.json({ access_token: 'B', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '2', email: 'b@example.com' }))
    const user = userEvent.setup()
    renderAuthHarness()
    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await user.click(await screen.findByRole('button', { name: 'Salir manual' }))
    await user.click(screen.getByRole('button', { name: 'Login B' }))
    logoutResponse.resolve(new Response(null, { status: 204 }))
    await waitFor(() => expect(screen.getByText('B')).toBeInTheDocument())
  })

  it('no envía requests protegidos sin token', async () => {
    const request = vi.fn()
    function AnonymousRequest() {
      const auth = useAuth()
      return (
        <button onClick={() => void auth.request('/protected').catch(request)}>Consultar</button>
      )
    }
    render(
      <AuthProvider>
        <AnonymousRequest />
      </AuthProvider>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Consultar' }))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ message: expect.any(String) }))
  })

  it('logout iniciado invalida el login en vuelo', async () => {
    const loginResponse = deferred<Response>()
    fetchMock.mockReturnValueOnce(loginResponse.promise)
    const user = userEvent.setup()
    renderAuthHarness()
    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await user.click(screen.getByRole('button', { name: 'Salir manual' }))
    loginResponse.resolve(Response.json({ access_token: 'A', token_type: 'bearer' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(screen.getByLabelText('token')).toBeEmptyDOMElement()
    expect(screen.getByLabelText('error')).toBeEmptyDOMElement()
  })

  it('login iniciado después de logout sobrevive a su respuesta tardía', async () => {
    const logoutResponse = deferred<Response>()
    fetchMock
      .mockResolvedValueOnce(Response.json({ access_token: 'A', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '1', email: 'a@example.com' }))
      .mockReturnValueOnce(logoutResponse.promise)
      .mockResolvedValueOnce(Response.json({ access_token: 'B', token_type: 'bearer' }))
      .mockResolvedValueOnce(Response.json({ id: '2', email: 'b@example.com' }))
    const user = userEvent.setup()
    renderAuthHarness()
    await user.click(screen.getByRole('button', { name: 'Login A' }))
    await user.click(await screen.findByRole('button', { name: 'Salir manual' }))
    await user.click(screen.getByRole('button', { name: 'Login B' }))
    logoutResponse.resolve(new Response(null, { status: 401 }))
    await waitFor(() => expect(screen.getByText('B')).toBeInTheDocument())
    expect(screen.getByLabelText('error')).toBeEmptyDOMElement()
  })

  it('rechaza rutas no relativas antes de enviar el request', async () => {
    const request = vi.fn()
    function InvalidPathProbe() {
      const auth = useAuth()
      return (
        <button onClick={() => void auth.request('//evil.example/path').catch(request)}>
          Probar
        </button>
      )
    }
    render(
      <AuthProvider>
        <InvalidPathProbe />
      </AuthProvider>,
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Probar' }))
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ message: expect.any(String) }))
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
