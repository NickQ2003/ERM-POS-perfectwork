import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { BomPage } from './BomPage'

const token = 'session-token'
const outputId = '00000000-0000-4000-8000-000000000001'
const ingredientId = '00000000-0000-4000-8000-000000000002'
const versionId = '00000000-0000-4000-8000-000000000003'

function renderPage(fetchMock: typeof fetch) {
  vi.stubGlobal('fetch', fetchMock)
  return render(
    <AuthContext.Provider
      value={{
        user: { id: 'owner', email: 'owner@example.com' },
        token,
        loading: false,
        error: null,
        login: vi.fn(),
        logout: vi.fn(),
        request: async <T,>(path: string, init: RequestInit = {}) => {
          const response = await fetch(`/api/v1${path}`, {
            ...init,
            headers: {
              Authorization: 'Bearer session-token',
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
      <BomPage />
    </AuthContext.Provider>,
  )
}

describe('BomPage', () => {
  it('lists real versions for a selected catalog variant and follows API pagination', async () => {
    const realVersion = {
      id: versionId,
      template_id: 'template-id',
      version: 7,
      components: [{ variant_id: ingredientId, quantity_per_unit: '2', unit: 'kg' }],
    }
    const request = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      if (url.includes('/catalog/products?'))
        return Promise.resolve(
          Response.json({
            data: [{ id: 'product-id', name: 'Producto' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      if (url.includes('/catalog/products/product-id/variants'))
        return Promise.resolve(
          Response.json({
            data: [{ id: outputId, name: 'Mesa', sku: 'M-1', product_id: 'product-id' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      if (url.includes(`/bom/variants/${outputId}/versions?page=1`))
        return Promise.resolve(
          Response.json({ data: [realVersion], total: 21, page: 1, page_size: 20 }),
        )
      if (url.includes(`/bom/variants/${outputId}/versions?page=2`))
        return Promise.resolve(
          Response.json({
            data: [{ ...realVersion, id: 'version-page-2', version: 6 }],
            total: 21,
            page: 2,
            page_size: 20,
          }),
        )
      return Promise.reject(new Error(`Unexpected request: ${url}`))
    })
    renderPage(request)

    fireEvent.change(await screen.findByLabelText('Variante de receta'), {
      target: { value: outputId },
    })
    expect(await screen.findByRole('option', { name: 'Versión 7' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Siguiente versiones' })).toBeEnabled()
    expect(screen.queryByLabelText('UUID de versión')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente versiones' }))
    expect(await screen.findByRole('option', { name: 'Versión 6' })).toBeInTheDocument()
    expect(request).toHaveBeenCalledWith(
      expect.stringContaining(`/bom/variants/${outputId}/versions?page=2&page_size=20`),
      expect.anything(),
    )
  })

  it('shows an empty state when the selected variant has no recipe versions', async () => {
    const request = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      if (url.includes('/catalog/products?'))
        return Promise.resolve(
          Response.json({
            data: [{ id: 'product-id', name: 'Producto' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      if (url.includes('/catalog/products/product-id/variants'))
        return Promise.resolve(
          Response.json({
            data: [{ id: outputId, name: 'Mesa', sku: 'M-1', product_id: 'product-id' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      return Promise.resolve(Response.json({ data: [], total: 0, page: 1, page_size: 20 }))
    })
    renderPage(request)

    fireEvent.change(await screen.findByLabelText('Variante de receta'), {
      target: { value: outputId },
    })
    expect(
      await screen.findByText('No hay versiones de receta para esta variante.'),
    ).toBeInTheDocument()
  })

  it.each([
    [401, 'La sesión venció o no es válida. Inicia sesión nuevamente.'],
    [403, 'Acceso denegado: requiere rol de propietario global.'],
  ])('reports version-list authorization failures (%i)', async (status, message) => {
    const request = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      if (url.includes('/catalog/products?'))
        return Promise.resolve(
          Response.json({
            data: [{ id: 'product-id', name: 'Producto' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      if (url.includes('/catalog/products/product-id/variants'))
        return Promise.resolve(
          Response.json({
            data: [{ id: outputId, name: 'Mesa', sku: 'M-1', product_id: 'product-id' }],
            total: 1,
            page: 1,
            page_size: 100,
          }),
        )
      return Promise.resolve(new Response(null, { status }))
    })
    renderPage(request)

    fireEvent.change(await screen.findByLabelText('Variante de receta'), {
      target: { value: outputId },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('loads catalog variants and displays theoretical calculation quantities as decimal text', async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({
          data: [{ id: 'product-id', name: 'Producto' }],
          total: 1,
          page: 1,
          page_size: 100,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          data: [
            { id: outputId, name: 'Mesa', sku: 'M-1', product_id: 'product-id' },
            { id: ingredientId, name: 'Madera', sku: 'MAT-1', product_id: 'product-id' },
          ],
          total: 2,
          page: 1,
          page_size: 100,
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          id: versionId,
          template_id: 'template-id',
          version: 1,
          created_by: 'owner',
          components: [{ variant_id: ingredientId, quantity_per_unit: '0.125000', unit: 'kg' }],
        }),
      )
      .mockResolvedValueOnce(Response.json({ data: [], total: 0, page: 1, page_size: 20 }))
      .mockResolvedValueOnce(
        Response.json({
          id: versionId,
          template_id: 'template-id',
          version: 1,
          created_by: 'owner',
          components: [
            {
              variant_id: ingredientId,
              quantity_per_unit: '0.125000',
              unit: 'kg',
              required_quantity: '0.375000',
            },
          ],
        }),
      )
    renderPage(request)

    expect(await screen.findAllByRole('option', { name: /M-1 — Mesa/ })).toHaveLength(3)
    fireEvent.change(screen.getByLabelText('Variante fabricada'), { target: { value: outputId } })
    fireEvent.change(screen.getByLabelText('Variante componente'), {
      target: { value: ingredientId },
    })
    fireEvent.change(screen.getByLabelText('Cantidad por unidad'), {
      target: { value: '0.125000' },
    })
    fireEvent.change(screen.getByLabelText('Unidad'), { target: { value: 'kg' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear versión BOM' }))
    await screen.findByText('Versión 1 creada')
    fireEvent.change(screen.getByLabelText('Cantidad a producir'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: 'Calcular requerimientos' }))

    expect(await screen.findByText('0.375000')).toBeInTheDocument()
    expect(screen.getByText(/Cálculo teórico/)).toBeInTheDocument()
    expect(request).toHaveBeenLastCalledWith(
      expect.stringContaining(`/bom/versions/${versionId}/calculate`),
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ quantity: '3' }) }),
    )
  })

  it.each([
    [401, 'La sesión venció o no es válida. Inicia sesión nuevamente.'],
    [403, 'Acceso denegado: requiere rol de propietario global.'],
  ])('explains owner permission failure (%i)', async (status, message) => {
    renderPage(vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status })))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/catalog/products'),
        expect.objectContaining({
          headers: expect.objectContaining({ Authorization: `Bearer ${token}` }),
        }),
      ),
    )
  })
})
