import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { CashSessionsPage } from './CashSessionsPage'

function renderPage() {
  return render(
    <AuthContext.Provider
      value={{
        user: { id: 'owner-1', email: 'owner@example.com' },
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
          return (response.status === 204 ? null : response.json()) as Promise<T>
        },
      }}
    >
      <CashSessionsPage />
    </AuthContext.Provider>,
  )
}

const openSession = {
  id: 'session-1',
  company_id: 'company-1',
  status: 'open',
  opening_amount: '12345678901234.56',
  opened_at: '2026-11-30T12:00:00Z',
  opened_by: 'owner-1',
  closing_amount: null,
  closed_at: null,
  closed_by: null,
}

const closedSession = {
  ...openSession,
  id: 'session-2',
  status: 'closed',
  closing_amount: '120.00',
  closed_at: '2026-11-30T13:00:00Z',
  closed_by: 'owner-1',
}

afterEach(() => vi.restoreAllMocks())

describe('CashSessionsPage', () => {
  it('opens a session for the selected company and refreshes the real list', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies'))
        return Response.json([{ id: 'company-1', name: 'Empresa Uno' }])
      if (url.includes('/cash/sessions?'))
        return Response.json({ items: [openSession], total: 1, limit: 50, offset: 0 })
      if (url.endsWith('/cash/sessions') && init?.method === 'POST')
        return Response.json(openSession, { status: 201 })
      throw new Error(`Unexpected request: ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    fireEvent.change(screen.getByLabelText('Importe declarado al abrir'), {
      target: { value: '12345678901234.56' },
    })
    await user.click(screen.getByRole('button', { name: 'Registrar apertura' }))

    expect(await screen.findByRole('button', { name: /session-1/i })).toBeInTheDocument()
    expect(await screen.findByText('Apertura declarada.')).toBeInTheDocument()
    const openCall = fetchMock.mock.calls.find(
      ([input, init]) => String(input).endsWith('/cash/sessions') && init?.method === 'POST',
    )
    expect(JSON.parse(String(openCall?.[1]?.body))).toEqual({
      company_id: 'company-1',
      opening_amount: '12345678901234.56',
    })
    expect((openCall?.[1]?.headers as Record<string, string>)['Idempotency-Key']).toMatch(
      /^[0-9a-f-]{36}$/i,
    )
  })

  it('reuses the opening key after a network failure and creates a new key when payload changes', async () => {
    const user = userEvent.setup()
    const keys: string[] = []
    let attempt = 0
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies')) return Response.json([{ id: 'company-1', name: 'Uno' }])
      if (url.includes('/cash/sessions?'))
        return Response.json({ items: [], total: 0, limit: 50, offset: 0 })
      if (url.endsWith('/cash/sessions') && init?.method === 'POST') {
        keys.push((init.headers as Record<string, string>)['Idempotency-Key'])
        attempt += 1
        if (attempt === 1) throw new TypeError('network unavailable')
        return Response.json(openSession, { status: 201 })
      }
      throw new Error(`Unexpected request: ${url}`)
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    fireEvent.change(screen.getByLabelText('Importe declarado al abrir'), {
      target: { value: '10' },
    })
    await user.click(screen.getByRole('button', { name: 'Registrar apertura' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('network unavailable')
    await user.click(screen.getByRole('button', { name: 'Registrar apertura' }))
    await screen.findByText('Apertura declarada.')
    expect(keys[0]).toBe(keys[1])

    fireEvent.change(screen.getByLabelText('Importe declarado al abrir'), {
      target: { value: '11' },
    })
    await user.click(screen.getByRole('button', { name: 'Registrar apertura' }))
    expect(keys[2]).not.toBe(keys[1])
  })

  it('loads real company sessions and closes the selected open session with decimal strings', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/companies'))
        return Response.json([{ id: 'company-1', name: 'Empresa Uno' }])
      if (url.includes('/cash/sessions?'))
        return Response.json({
          items: [openSession, closedSession],
          total: 2,
          limit: 50,
          offset: 0,
        })
      if (url.endsWith('/cash/sessions') && init?.method === 'POST')
        return Response.json(openSession, { status: 201 })
      if (url.endsWith('/cash/sessions/session-1/close'))
        return Response.json({
          ...openSession,
          status: 'closed',
          closing_amount: '99999999999999.99',
        })
      throw new Error(`Unexpected request: ${url}`)
    })
    renderPage()

    expect(
      await screen.findByText(
        /una única sesión abierta por empresa es un supuesto pendiente de aprobación/i,
      ),
    ).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Empresa'), 'company-1')
    expect(await screen.findByRole('button', { name: /session-1/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /session-2/i })).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/cash/sessions?company_id=company-1&limit=50&offset=0'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer memory-token' }),
      }),
    )
    await user.click(screen.getByRole('button', { name: /session-1/i }))
    expect(await screen.findByText('12345678901234.56')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Importe declarado al cierre'), {
      target: { value: '99999999999999.99' },
    })
    await user.click(screen.getByRole('button', { name: 'Registrar cierre' }))
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Sesión cerrada' })).toBeInTheDocument(),
    )
    const closeCall = fetchMock.mock.calls.find(([input]) =>
      String(input).endsWith('/cash/sessions/session-1/close'),
    )
    expect(JSON.parse(String(closeCall?.[1]?.body))).toEqual({
      closing_amount: '99999999999999.99',
    })
    expect((closeCall?.[1]?.headers as Record<string, string>)['Idempotency-Key']).toMatch(
      /^[0-9a-f-]{36}$/i,
    )
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('paginates the company session list', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.endsWith('/companies'))
        return Response.json([{ id: 'company-1', name: 'Empresa Uno' }])
      if (url.includes('offset=0'))
        return Response.json({
          items: Array.from({ length: 50 }, (_, index) => ({
            ...openSession,
            id: `session-${index + 1}`,
          })),
          total: 51,
          limit: 50,
          offset: 0,
        })
      if (url.includes('offset=50'))
        return Response.json({ items: [closedSession], total: 51, limit: 50, offset: 50 })
      return Response.json({ detail: 'denied' }, { status: 403 })
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    expect(await screen.findByText('1–50 de 51 sesiones')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Página siguiente' }))
    expect(await screen.findByRole('button', { name: /session-2/i })).toBeInTheDocument()
    expect(screen.getByText('51–51 de 51 sesiones')).toBeInTheDocument()
  })

  it('shows API errors when the company session list cannot be loaded', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).endsWith('/companies'))
        return Response.json([{ id: 'company-1', name: 'Empresa Uno' }])
      return Response.json({ detail: 'denied' }, { status: 403 })
    })
    renderPage()
    await user.selectOptions(await screen.findByLabelText('Empresa'), 'company-1')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Acceso denegado: requiere rol de propietario global.',
    )
  })

  it.each([
    [401, 'La sesión venció o no es válida. Inicia sesión nuevamente.'],
    [403, 'Acceso denegado: requiere rol de propietario global.'],
  ])('explains authorization failure %i while loading companies', async (status, message) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ detail: 'denied' }, { status }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(
      screen.getByText(
        /una única sesión abierta por empresa es un supuesto pendiente de aprobación/i,
      ),
    ).toBeInTheDocument()
  })
})
