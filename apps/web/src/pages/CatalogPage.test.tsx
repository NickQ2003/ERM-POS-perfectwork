import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { CatalogPage } from './CatalogPage'

function renderPage(path = '/app/catalogo') {
  return render(
    <MemoryRouter initialEntries={[path]}>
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
        <Routes>
          <Route path="/app/catalogo" element={<CatalogPage />} />
          <Route path="/app/catalogo/:productId" element={<CatalogPage />} />
        </Routes>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

describe('CatalogPage', () => {
  it('recupera la ficha por ID y permite abrirla directamente con una sección', async () => {
    const product = {
      id: 'p-42',
      name: 'Producto directo',
      description: 'Lectura individual',
      product_type: 'sellable',
      is_active: true,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/catalog/products/p-42')) return Response.json(product)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      return Response.json({ data: [], page: 1, page_size: 100, total: 0 })
    })

    renderPage('/app/catalogo/p-42?seccion=variantes')

    expect(await screen.findByRole('heading', { name: 'Producto directo' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Variantes' })).toHaveAttribute('aria-current', 'page')
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/catalog/products/p-42'),
      expect.anything(),
    )
    vi.restoreAllMocks()
  })

  it('opera Variantes dentro de la ficha vinculándolas al producto de la ruta', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'p-variant',
      name: 'Producto variantes',
      description: 'Descripción editable',
      product_type: 'sellable',
      is_active: true,
    }
    let createdBody: unknown
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/catalog/products/p-variant')) return Response.json(product)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      if (url.includes('/catalog/products/p-variant/variants') && init?.method === 'POST') {
        createdBody = JSON.parse(String(init.body))
        return Response.json(
          { id: 'variant-1', product_id: 'p-variant', sku: 'SKU-1', name: 'Talla M' },
          { status: 201 },
        )
      }
      if (url.includes('/catalog/products/p-variant/variants'))
        return Response.json({
          data: [{ id: 'variant-1', product_id: 'p-variant', sku: 'SKU-1', name: 'Talla M' }],
          page: 1,
          page_size: 100,
          total: 1,
        })
      return Response.json([])
    })

    renderPage('/app/catalogo/p-variant?seccion=variantes')
    await screen.findByRole('heading', { name: 'Producto variantes' })
    await user.type(screen.getByLabelText('SKU'), 'SKU-1')
    await user.type(screen.getAllByLabelText('Nombre').at(-1)!, 'Talla M')
    await user.click(screen.getByRole('button', { name: 'Crear variante' }))

    await waitFor(() => expect(createdBody).toEqual({ sku: 'SKU-1', name: 'Talla M' }))
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/variants'))).toBe(true)
  })

  it('edita Datos desde la ficha y guarda el producto de la URL', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'p-data',
      name: 'Nombre anterior',
      description: null,
      product_type: 'physical',
      is_active: true,
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/catalog/products/p-data') && init?.method === 'PATCH')
        return Response.json({ ...product, name: 'Nombre nuevo' })
      if (url.endsWith('/catalog/products/p-data')) return Response.json(product)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      return Response.json({ data: [], page: 1, page_size: 20, total: 0 })
    })

    renderPage('/app/catalogo/p-data?seccion=datos')
    const name = await screen.findByLabelText('Nombre')
    await user.clear(name)
    await user.type(name, 'Nombre nuevo')
    await user.click(screen.getByRole('button', { name: 'Guardar producto' }))

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(true),
    )
    expect(fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')?.[0]).toContain(
      '/catalog/products/p-data',
    )
    expect(await screen.findByRole('heading', { name: 'Nombre nuevo' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Productos' })).not.toBeInTheDocument()
  })

  it('registra precios para la empresa fija de cada formulario con una sola variante', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'p-prices',
      name: 'Producto precios',
      description: null,
      product_type: 'sellable',
      is_active: true,
    }
    const calls: { url: string; method: string; body?: unknown }[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method || 'GET'
      calls.push({
        url,
        method,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      })
      if (url.endsWith('/catalog/products/p-prices')) return Response.json(product)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      if (url.includes('/catalog/products/p-prices/variants'))
        return Response.json({
          data: [{ id: 'v-prices', product_id: 'p-prices', sku: 'SKU-P', name: 'Base' }],
          page: 1,
          page_size: 100,
          total: 1,
        })
      if (url.includes('/companies'))
        return Response.json([
          { id: 'other', name: 'Tienda Centro' },
          { id: 'perfectwork', name: 'PerfectWork · Demo' },
          { id: 'supercupos', name: 'Supercupos' },
        ])
      if (url.includes('/catalog/variants/v-prices/prices') && method === 'POST')
        return Response.json({ id: 'price-1' }, { status: 201 })
      if (method === 'PUT' && url.includes('/publication'))
        return Response.json({ is_published: true })
      if (url.includes('/catalog/variants/v-prices/prices')) return Response.json([])
      return Response.json([])
    })

    renderPage('/app/catalogo/p-prices?seccion=precios')
    await screen.findByRole('option', { name: 'SKU-P — Base' })
    await user.selectOptions(await screen.findByLabelText('Variante'), 'v-prices')
    const targets = [
      ['Precio mayorista · Supercupos', 'supercupos', 'supercupos_web'],
      ['Precio minorista · PerfectWork', 'perfectwork', 'perfectwork_web'],
      ['Precio POS · PerfectWork', 'perfectwork', 'pos'],
      ['Precio POS · Supercupos', 'supercupos', 'pos'],
    ]
    for (const [name, company, channel] of targets) {
      const form = screen.getByRole('form', { name })
      expect(within(form).queryByRole('combobox')).not.toBeInTheDocument()
      await user.type(within(form).getByLabelText('Precio'), '1250')
      await user.click(within(form).getByRole('button', { name: 'Registrar precio' }))
      expect(calls).toContainEqual({
        url: expect.stringContaining('/catalog/variants/v-prices/prices'),
        method: 'POST',
        body: { company_id: company, channel, amount: '1250', valid_from: null, valid_to: null },
      })
    }
    await user.selectOptions(
      screen.getByLabelText('Empresa', { selector: 'select' }),
      'perfectwork',
    )
    await user.click(screen.getByRole('button', { name: 'Guardar publicación' }))
    await waitFor(() =>
      expect(calls.some((call) => call.method === 'PUT' && call.url.includes('/publication'))).toBe(
        true,
      ),
    )
    expect(
      calls.filter((call) => call.method === 'POST' && call.url.includes('/prices')),
    ).toHaveLength(4)
    vi.restoreAllMocks()
  })

  it('edita una ruta heredada por variante conservando los procesos omitidos', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'cards',
      name: 'Tarjetas',
      description: null,
      product_type: 'sellable',
      is_active: true,
    }
    const processes = [
      {
        template_id: 'design',
        workflow_version_id: 'design-v1',
        name: 'Revisión de arte',
        version: 1,
        enabled: true,
        steps: [
          { key: 'review', name: 'Revisar medidas', enabled: true, enabled_by_default: true },
        ],
      },
      {
        template_id: 'laminate',
        workflow_version_id: 'laminate-v1',
        name: 'Laminado en frío',
        version: 1,
        enabled: true,
        steps: [],
      },
    ]
    const base = { version: 1, inherited: false, processes }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/catalog/products/cards')) return Response.json(product)
      if (url.includes('/products/cards/variants'))
        return Response.json({
          data: [{ id: 'plain', product_id: 'cards', sku: '44', name: 'Sin acabado' }],
          total: 1,
        })
      if (url.endsWith('/production-pipeline')) return Response.json(base)
      if (url.endsWith('/production-pipeline?variant_id=plain'))
        return init?.method === 'POST'
          ? Response.json({
              version: 1,
              inherited: false,
              processes: [
                { ...processes[0], steps: [{ ...processes[0].steps[0], enabled: false }] },
                { ...processes[1], enabled: false },
              ],
            })
          : Response.json({ ...base, inherited: true })
      if (url.includes('/bom/variants/plain/versions')) return Response.json({ data: [] })
      if (url.endsWith('/workflow-templates')) return Response.json([])
      return Response.json({ data: [], page: 1, page_size: 20, total: 0 })
    })

    renderPage('/app/catalogo/cards?seccion=fabricacion')
    await screen.findByRole('option', { name: '44 · Sin acabado' })
    await user.selectOptions(screen.getByLabelText('Editar ruta para'), 'plain')
    expect(await screen.findByText(/hereda la ruta base/)).toBeInTheDocument()
    await user.click(screen.getByText(/Ver y ajustar pasos/, { selector: 'summary' }))
    const step = screen.getByRole('switch', { name: 'Incluir paso Revisar medidas' })
    expect(step).toBeChecked()
    await user.click(step)
    await user.click(screen.getByRole('switch', { name: 'Incluir proceso Laminado en frío' }))
    await user.click(screen.getByRole('button', { name: 'Guardar ruta de la variante' }))

    expect(await screen.findByText('Ruta de la variante · versión 1')).toBeInTheDocument()
    const save = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
    expect(save?.[0]).toContain('/production-pipeline?variant_id=plain')
    expect(JSON.parse(String(save?.[1]?.body))).toEqual({
      processes: [
        {
          workflow_version_id: 'design-v1',
          enabled: true,
          step_overrides: { review: false },
        },
        { workflow_version_id: 'laminate-v1', enabled: false, step_overrides: {} },
      ],
    })
    expect(
      screen.getByRole('switch', { name: 'Incluir proceso Laminado en frío' }),
    ).not.toBeChecked()
    await user.selectOptions(screen.getByLabelText('Editar ruta para'), '')
    expect(
      await screen.findByRole('switch', { name: 'Incluir proceso Laminado en frío' }),
    ).toBeChecked()
    vi.restoreAllMocks()
  })

  it('carga y sube imágenes desde la sección Imágenes de la ficha directa', async () => {
    const user = userEvent.setup()
    const product = {
      id: 'p-images',
      name: 'Producto imágenes',
      description: null,
      product_type: 'physical',
      is_active: true,
    }
    vi.stubGlobal(
      'URL',
      Object.assign(class TestURL extends URL {}, {
        createObjectURL: vi.fn(() => 'blob:direct-product-image'),
        revokeObjectURL: vi.fn(),
      }),
    )
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/catalog/products/p-images')) return Response.json(product)
      if (url.includes('/catalog/products?'))
        return Response.json({ data: [product], page: 1, page_size: 20, total: 1 })
      if (url.endsWith('/catalog/products/p-images/media') && init?.method === 'POST')
        return Response.json({ id: 'media-direct', content_type: 'image/png' }, { status: 201 })
      if (url.includes('/catalog/products/p-images/media/media-direct/content'))
        return new Response('png', { headers: { 'Content-Type': 'image/png' } })
      if (url.includes('/catalog/products/p-images/media'))
        return Response.json([{ id: 'media-direct', content_type: 'image/png' }])
      return Response.json({ data: [], page: 1, page_size: 100, total: 0 })
    })

    renderPage('/app/catalogo/p-images?seccion=imagenes')
    const file = new File(['png'], 'producto.png', { type: 'image/png' })
    await user.upload(await screen.findByLabelText('Añadir imagen'), file)

    await screen.findByRole('img', { name: 'Imagen del producto Producto imágenes' })
    expect(
      fetchMock.mock.calls.some(
        ([url, init]) =>
          String(url).endsWith('/catalog/products/p-images/media') && init?.method === 'POST',
      ),
    ).toBe(true)
    vi.restoreAllMocks()
  })

  it('presenta error si la lectura directa por ID devuelve 404', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/catalog/products/missing'))
        return new Response('{}', { status: 404 })
      return Response.json({ data: [], page: 1, page_size: 20, total: 0 })
    })

    renderPage('/app/catalogo/missing')

    expect(await screen.findByRole('alert')).toHaveTextContent('404')
    expect(screen.queryByRole('heading', { name: 'Ficha de producto' })).not.toBeInTheDocument()
    vi.restoreAllMocks()
  })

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

  it('loads variants and blocks price entry when its fixed company is missing or ambiguous', async () => {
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
        return Response.json([
          { id: 'other', name: 'Tienda Centro' },
          { id: 'co-1', name: 'PerfectWork' },
          { id: 'co-2', name: 'PerfectWork · Demo' },
        ])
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
    expect(screen.getByRole('option', { name: 'Tienda Centro' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Registrar precio' })).not.toBeInTheDocument()
    expect(screen.getByText(/no se encontró una empresa única/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('UUID de empresa')).not.toBeInTheDocument()
    vi.restoreAllMocks()
  })
})
