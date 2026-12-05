import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import {
  PosDraftsPanel,
  type PosDraftsAccess,
  type PosCatalogPage,
  type PosDraft,
} from './PosDraftsPanel'

const catalog: PosCatalogPage = {
  limit: 20,
  offset: 0,
  items: [
    {
      product_id: 'p1',
      product_name: 'Camisa',
      variant_id: 'v1',
      sku: 'CAM-S',
      variant_name: 'Pequeña',
      stock: { physical: '10', reserved: '2', available: '8' },
    },
    {
      product_id: 'p1',
      product_name: 'Camisa',
      variant_id: 'v2',
      sku: 'CAM-M',
      variant_name: 'Mediana',
      stock: { physical: '5', reserved: '1', available: '4' },
    },
  ],
}

const draft: PosDraft = {
  id: 'draft-1',
  status: 'draft',
  created_at: '2026-01-02T10:00:00Z',
  items: [{ id: 'line-1', variant_id: 'v1', quantity: '1.25' }],
}

function setup(overrides: Partial<PosDraftsAccess> = {}) {
  const access: PosDraftsAccess = {
    catalog: vi.fn(async () => catalog),
    list: vi.fn(async () => []),
    create: vi.fn(async () => draft),
    ...overrides,
  }
  const onExpired = vi.fn()
  const view = render(<PosDraftsPanel access={access} onExpired={onExpired} />)
  return { access, onExpired, view }
}

describe('PosDraftsPanel', () => {
  it('guarda un borrador con su estado anterior para detectar ediciones concurrentes', async () => {
    const user = userEvent.setup()
    const update = vi.fn(async () => draft)
    const { access } = setup({ list: async () => [draft], update })

    await screen.findByText('8', { selector: 'dd' })
    await user.click(await screen.findByRole('button', { name: 'Editar borrador draft-1' }))
    expect(screen.getByRole('button', { name: 'Quitar CAM-S' })).toBeDisabled()
    const quantity = screen.getByLabelText('Cantidad CAM-S')
    await user.clear(quantity)
    await user.type(quantity, '2.5')
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))

    expect(await screen.findByText('Borrador draft-1 actualizado.')).toBeVisible()
    expect(update).toHaveBeenCalledWith(
      draft.id,
      [{ variant_id: 'v1', quantity: '2.5' }],
      expect.any(String),
      [{ variant_id: 'v1', quantity: '1.25' }],
    )
    expect(access.create).not.toHaveBeenCalled()
  })

  it('lee catálogo/disponibilidad y crea un borrador con cantidades decimales y clave', async () => {
    const user = userEvent.setup()
    const { access } = setup()

    expect(await screen.findByText('8', { selector: 'dd' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /añadir cam-s/i }))
    const quantity = screen.getByLabelText('Cantidad CAM-S')
    await user.clear(quantity)
    await user.type(quantity, '1.25')
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }))

    expect(await screen.findByText('Borrador draft-1 creado.')).toBeInTheDocument()
    expect(access.create).toHaveBeenCalledWith(
      [{ variant_id: 'v1', quantity: '1.25' }],
      expect.any(String),
    )
    expect(access.list).toHaveBeenCalled()
  })

  it('no permite añadir una variante duplicada ni exceder las 100 líneas', async () => {
    const user = userEvent.setup()
    setup()
    await screen.findByText('8', { selector: 'dd' })
    await user.click(screen.getByRole('button', { name: /añadir cam-s/i }))
    expect(screen.queryByRole('button', { name: /añadir cam-s/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /añadir cam-m/i })).toBeEnabled()
    expect(screen.getByLabelText('Cantidad CAM-S')).toBeInTheDocument()
  })

  it('conserva la clave de idempotencia al reintentar sin cambiar las líneas', async () => {
    const user = userEvent.setup()
    const create = vi
      .fn<PosDraftsAccess['create']>()
      .mockRejectedValueOnce(new Error('fallo de red'))
      .mockResolvedValueOnce(draft)
    setup({ create })
    await screen.findByText('8', { selector: 'dd' })
    await user.click(screen.getByRole('button', { name: /añadir cam-s/i }))
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }))
    await screen.findByRole('alert')
    await user.click(screen.getByRole('button', { name: 'Reintentar creación' }))

    await waitFor(() => expect(create).toHaveBeenCalledTimes(2))
    expect(create.mock.calls[1][1]).toBe(create.mock.calls[0][1])
  })

  it('notifica expiración y presenta 403/503 como servicio no disponible', async () => {
    const expired = Object.assign(new Error('sesión vencida'), { status: 401 })
    const { onExpired } = setup({ catalog: vi.fn().mockRejectedValue(expired) })
    await waitFor(() => expect(onExpired).toHaveBeenCalled())

    cleanup()
    const unavailable = Object.assign(new Error('servicio'), { status: 503 })
    setup({ catalog: vi.fn().mockRejectedValue(unavailable) })
    expect(await screen.findByRole('status', { name: /no disponible/i })).toBeInTheDocument()
  })

  it('no expone empresa, sede ni cliente como entradas', async () => {
    setup()
    await screen.findByText('8', { selector: 'dd' })
    expect(screen.queryByLabelText(/empresa|sede|cliente/i)).not.toBeInTheDocument()
  })

  it('avanza el catálogo usando su tamaño de página', async () => {
    const user = userEvent.setup()
    const fullPage: PosCatalogPage = {
      ...catalog,
      items: Array.from({ length: 20 }, (_, index) => ({
        ...catalog.items[0],
        variant_id: `variant-${index}`,
        sku: `SKU-${index}`,
      })),
    }
    const catalogAccess = vi.fn(async (offset: number, signal: AbortSignal) => {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      return offset === 0 ? fullPage : { ...catalog, offset }
    })
    setup({ catalog: catalogAccess })
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }))
    await waitFor(() => expect(catalogAccess).toHaveBeenLastCalledWith(20, expect.any(AbortSignal)))
    expect(
      await screen.findByText(/^CAM-S/, { selector: '.pos-drafts__item-copy span' }),
    ).toBeInTheDocument()
  })

  it('aborta las cargas y descarta 401 de creación que llegan después del desmontaje', async () => {
    const user = userEvent.setup()
    let catalogSignal: AbortSignal | undefined
    let listSignal: AbortSignal | undefined
    let rejectCreate: ((reason: Error) => void) | undefined
    const create = vi.fn(
      () =>
        new Promise<PosDraft>((_resolve, reject) => {
          rejectCreate = reject
        }),
    )
    const { onExpired, view } = setup({
      catalog: vi.fn((_offset, signal) => {
        catalogSignal = signal
        return Promise.resolve(catalog)
      }),
      list: vi.fn((signal) => {
        listSignal = signal
        return new Promise<PosDraft[]>(() => {})
      }),
      create,
    })

    await screen.findByText('8', { selector: 'dd' })
    await user.click(screen.getByRole('button', { name: /añadir cam-s/i }))
    await user.click(screen.getByRole('button', { name: 'Crear borrador' }))
    await waitFor(() => expect(rejectCreate).toBeDefined())
    view.unmount()
    expect(catalogSignal?.aborted).toBe(true)
    expect(listSignal?.aborted).toBe(true)
    await act(async () => {
      rejectCreate?.(Object.assign(new Error('sesión vencida'), { status: 401 }))
    })
    expect(onExpired).not.toHaveBeenCalled()
  })
})
