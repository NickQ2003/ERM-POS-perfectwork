import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { CatalogPage } from './CatalogPage'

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
          if (response.status === 204) return null as T
          if (response.headers.get('Content-Type') === 'image/png')
            return (await response.blob()) as T
          return (await response.json()) as T
        },
      }}
    >
      <CatalogPage />
    </AuthContext.Provider>,
  )
}

describe('CatalogPage', () => {
  it('gestiona imágenes del producto con binario crudo y descarga previa autenticada', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'URL',
      Object.assign(class TestURL extends URL {}, {
        createObjectURL: vi.fn(() => 'blob:product-image'),
        revokeObjectURL: vi.fn(),
      }),
    )
    const product = {
      id: 'product-1',
      name: 'Camisa',
      description: null,
      product_type: 'physical',
      is_active: true,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/media/media-1') && init?.method === 'DELETE')
        return new Response(null, { status: 204 })
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      if (url.includes('/catalog/products/product-1/media') && init?.method === 'POST')
        return Response.json({ id: 'media-1', content_type: 'image/png' }, { status: 201 })
      if (url.includes('/catalog/products/product-1/media/media-1/content'))
        return new Response('png', {
          headers: { 'Content-Type': 'image/png' },
        })
      if (url.includes('/catalog/products/product-1/media'))
        return Response.json([{ id: 'media-1', content_type: 'image/png' }])
      return Response.json([])
    })
    renderPage()

    await user.click(await screen.findByRole('button', { name: 'Imágenes de Camisa' }))
    expect(
      await screen.findByRole('img', { name: 'Imagen del producto Camisa' }),
    ).toBeInTheDocument()
    const file = new File(['png'], 'camisa.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('Añadir imagen'), file)
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
    )
    const upload = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]
    expect(upload?.body).toBe(file)
    expect(new Headers(upload?.headers).get('Content-Type')).toBe('image/png')
    expect(new Headers(upload?.headers).get('Authorization')).toBe('Bearer memory-token')
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    await user.click(await screen.findByRole('button', { name: 'Eliminar imagen 1' }))
    expect(confirm).toHaveBeenCalled()
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) => String(url).endsWith('/media/media-1') && init?.method === 'DELETE',
        ),
      ).toBe(true),
    )
    vi.restoreAllMocks()
  })

  it('lists product categories with pagination and adds/removes via catalog endpoints', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'product-1',
      name: 'Camisa',
      description: null,
      product_type: 'physical',
      is_active: true,
    }
    const category = { id: 'category-1', name: 'Ropa', description: null, is_active: true }
    let linked = false
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      if (url.includes('/catalog/categories?'))
        return Response.json({ data: [category], page: 1, page_size: 20, total: 1 })
      if (
        url.includes('/catalog/products/product-1/categories/category-1') &&
        init?.method === 'PUT'
      ) {
        linked = true
        return Response.json({ product_id: 'product-1', category_id: 'category-1' })
      }
      if (
        url.includes('/catalog/products/product-1/categories/category-1') &&
        init?.method === 'DELETE'
      ) {
        linked = false
        return new Response(null, { status: 204 })
      }
      if (url.includes('/catalog/products/product-1/categories?'))
        return Response.json({
          data: linked ? [category] : [],
          page: 1,
          page_size: 20,
          total: linked ? 1 : 0,
        })
      if (url.includes('/catalog/products/product-1/variants'))
        return Response.json({ data: [], page: 1, page_size: 100, total: 0 })
      if (url.includes('/catalog/categories/')) return Response.json(category)
      if (url.includes('/catalog/attributes'))
        return Response.json({ data: [], page: 1, page_size: 20, total: 0 })
      return Response.json([])
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderPage()

    await user.selectOptions(await screen.findByLabelText('Producto para categorías'), 'product-1')
    expect(await screen.findByText('No hay categorías asociadas.')).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Añadir categoría'), 'category-1')
    await user.click(screen.getByRole('button', { name: 'Asociar categoría' }))
    expect((await screen.findAllByText('Ropa')).length).toBeGreaterThan(0)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/catalog/products/product-1/categories?page=1&page_size=20'),
      expect.anything(),
    )
    await user.click(screen.getByRole('button', { name: 'Quitar categoría Ropa' }))
    expect(confirm).toHaveBeenCalled()
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    )
    vi.restoreAllMocks()
  })

  it('loads products using the in-memory bearer token and renders backend results', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [
            {
              id: 'p-1',
              name: 'Camisa',
              description: null,
              product_type: 'physical',
              is_active: true,
            },
          ],
          page: 1,
          page_size: 20,
          total: 1,
        }),
        { status: 200 },
      ),
    )
    renderPage()

    expect((await screen.findAllByText('Camisa')).length).toBeGreaterThan(0)
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/catalog/products?page=1&page_size=20'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer memory-token' }),
      }),
    )
    fetchMock.mockRestore()
  })

  it('explains the owner-only permission response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Global owner access required' }), { status: 403 }),
    )
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('requiere rol de propietario global')
    vi.restoreAllMocks()
  })

  it('edits and deactivates a product through PATCH and DELETE with confirmation', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'p-1',
      name: 'Camisa',
      description: null,
      product_type: 'physical',
      is_active: true,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'PATCH') return Response.json({ ...product, name: 'Camisa nueva' })
      if (init?.method === 'DELETE') return new Response(null, { status: 204 })
      return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    renderPage()
    await screen.findByRole('button', { name: 'Editar producto Camisa' })
    await user.click(screen.getByRole('button', { name: 'Editar producto Camisa' }))
    await user.clear(screen.getByLabelText('Nombre del producto Camisa'))
    await user.type(screen.getByLabelText('Nombre del producto Camisa'), 'Camisa nueva')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    )
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[0]).toContain(
      '/catalog/products/p-1',
    )
    await user.click(screen.getByRole('button', { name: 'Desactivar producto Camisa' }))
    expect(confirm).toHaveBeenCalled()
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'DELETE')).toBe(true),
    )
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'DELETE')?.[0]).toContain(
      '/catalog/products/p-1',
    )
    expect(await screen.findByRole('status')).toHaveTextContent('precios e historial conservados')
    vi.restoreAllMocks()
  })

  it('asks the user to sign in again after an unauthorized response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 401 }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Inicia sesión nuevamente')
    vi.restoreAllMocks()
  })

  it('creates a product using the catalog input contract', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      if (init?.method === 'POST')
        return new Response(
          JSON.stringify({
            id: 'p-2',
            name: 'Mesa',
            description: null,
            product_type: 'physical',
            is_active: true,
          }),
          { status: 201 },
        )
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'p-2',
              name: 'Mesa',
              description: null,
              product_type: 'physical',
              is_active: true,
            },
          ],
          page: 1,
          page_size: 20,
          total: 1,
        }),
        { status: 200 },
      )
    })
    renderPage()
    await user.type(screen.getAllByLabelText('Nombre')[0], 'Mesa')
    await user.click(screen.getByRole('button', { name: 'Crear producto' }))
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true),
    )
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[0]).toContain(
      '/catalog/products',
    )
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]).toEqual(
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'Mesa', description: null, product_type: 'physical' }),
      }),
    )
    vi.restoreAllMocks()
  })

  it('loads variants from the backend and uses real companies for price and publication', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/catalog/products?')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'product-1',
                name: 'Camisa',
                description: null,
                product_type: 'physical',
                is_active: true,
              },
            ],
            page: 1,
            page_size: 20,
            total: 1,
          }),
        )
      }
      if (url.includes('/companies'))
        return new Response(JSON.stringify([{ id: 'company-1', name: 'Tienda Centro' }]))
      if (url.includes('/products/product-1/variants')) {
        return new Response(
          JSON.stringify({
            data: [
              {
                id: 'variant-1',
                product_id: 'product-1',
                sku: 'CAM-1',
                name: 'Camisa M',
                is_active: true,
              },
            ],
            page: 1,
            page_size: 20,
            total: 1,
          }),
        )
      }
      return new Response(JSON.stringify([]))
    })
    renderPage()

    await screen.findAllByRole('option', { name: 'Camisa' })
    await user.selectOptions(screen.getAllByLabelText('Producto')[1], 'product-1')
    await waitFor(() =>
      expect(screen.getByRole('option', { name: 'CAM-1 — Camisa M' })).toBeInTheDocument(),
    )
    await user.selectOptions(await screen.findByLabelText('Variante'), 'variant-1')
    expect(await screen.findByRole('option', { name: 'CAM-1 — Camisa M' })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/companies'), expect.anything())
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/catalog/products/product-1/variants?page=1&page_size=100'),
      expect.anything(),
    )
    expect(screen.getAllByRole('option', { name: 'Tienda Centro' })).toHaveLength(4)
    expect(screen.getByRole('form', { name: 'Precio mayorista · Supercupos' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Precio minorista · PerfectWork' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Precio POS' })).toBeInTheDocument()
    expect(screen.queryByLabelText('UUID de empresa')).not.toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
