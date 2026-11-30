import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { CatalogDefinitions } from './CatalogDefinitions'

function renderDefinitions() {
  return render(
    <AuthContext.Provider
      value={{
        user: { id: 'owner-1', email: 'owner@example.com' },
        token: 'token',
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
      <CatalogDefinitions />
    </AuthContext.Provider>,
  )
}

const page = (data: unknown[], total = data.length, current = 1) =>
  Response.json({ data, total, page: current, page_size: 20 })

describe('CatalogDefinitions', () => {
  it('shows a sign-in message for 401 responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }))
    renderDefinitions()
    expect(await screen.findByText(/Inicia sesión nuevamente/)).toBeInTheDocument()
    vi.restoreAllMocks()
  })

  it('explains that categories and attributes require global owner access', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }))
    renderDefinitions()
    expect(await screen.findByText(/propietario global/)).toBeInTheDocument()
    vi.restoreAllMocks()
  })

  it('submits validated definition fields and reports API validation errors', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST') return new Response('{}', { status: 422 })
      return page([])
    })
    renderDefinitions()
    const category = screen.getByRole('heading', { name: 'Categorías' }).parentElement!
    await user.type(within(category).getByLabelText('Nombre de categoría'), 'Ropa')
    await user.type(within(category).getByLabelText('Descripción'), 'Prendas')
    await user.click(within(category).getByRole('button', { name: 'Crear categoría' }))
    expect(await screen.findByText(/Revisa los campos/)).toBeInTheDocument()
    const call = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(call?.[0]).toContain('/catalog/categories')
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ name: 'Ropa', description: 'Prendas' })
    vi.restoreAllMocks()
  })

  it('uses server pagination and soft-deletes definitions through DELETE', async () => {
    const user = userEvent.setup()
    const item = { id: 'cat-1', name: 'Ropa', description: null, is_active: true }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      if (url.includes('/categories?page=2')) return page([], 21, 2)
      if (url.includes('/categories')) return page([item], 21)
      return page([])
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderDefinitions()
    const category = screen.getByRole('heading', { name: 'Categorías' }).parentElement!
    await within(category).findByText('Ropa')
    await user.click(within(category).getByRole('button', { name: 'Siguiente' }))
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/catalog/categories?page=2&page_size=20'),
        expect.anything(),
      ),
    )
    await user.click(within(category).getByRole('button', { name: 'Anterior' }))
    await within(category).findByText('Ropa')
    await user.click(within(category).getByRole('button', { name: 'Eliminar' }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    )
    expect(await screen.findByRole('status')).toHaveTextContent('eliminada lógicamente')
    vi.restoreAllMocks()
  })

  it('requires a non-empty name in the browser before submitting', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(page([]))
    renderDefinitions()
    const category = screen.getByRole('heading', { name: 'Categorías' }).parentElement!
    const form = within(category).getByRole('button', { name: 'Crear categoría' }).closest('form')!
    await user.click(within(form).getByRole('button', { name: 'Crear categoría' }))
    expect(within(category).getByLabelText('Nombre de categoría')).toBeInvalid()
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    vi.restoreAllMocks()
  })
})
