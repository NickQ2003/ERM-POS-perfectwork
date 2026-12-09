import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth-context'
import { WorkflowTemplatesPage } from './WorkflowTemplatesPage'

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
      <WorkflowTemplatesPage />
    </AuthContext.Provider>,
  )
}

describe('WorkflowTemplatesPage', () => {
  it('creates and inspects real immutable workflow configuration versions', async () => {
    const user = userEvent.setup()
    let createdVersion = false
    const definition = {
      steps: [{ key: 'revision', name: 'Revisión', enabled_by_default: false }],
      transitions: [],
    }
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (init?.method === 'POST' && url.endsWith('/workflow-templates'))
        return Response.json(
          {
            id: 'template-1',
            name: 'Aprobaciones internas',
            description: null,
            owner_user_id: 'owner-1',
            created_at: '2026-01-01',
          },
          { status: 201 },
        )
      if (init?.method === 'POST' && url.endsWith('/versions')) {
        createdVersion = true
        return Response.json(
          {
            id: 'version-1',
            template_id: 'template-1',
            version: 1,
            definition,
            created_by: 'owner-1',
            created_at: '2026-01-01',
          },
          { status: 201 },
        )
      }
      if (url.endsWith('/versions'))
        return Response.json(
          createdVersion
            ? [
                {
                  id: 'version-1',
                  template_id: 'template-1',
                  version: 1,
                  definition,
                  created_by: 'owner-1',
                  created_at: '2026-01-01',
                },
              ]
            : [],
        )
      if (url.includes('/workflow-templates/template-1/versions/'))
        return Response.json({
          id: 'version-1',
          template_id: 'template-1',
          version: 1,
          definition,
          created_by: 'owner-1',
          created_at: '2026-01-01',
        })
      return Response.json([
        {
          id: 'template-1',
          name: 'Aprobaciones internas',
          description: null,
          owner_user_id: 'owner-1',
          created_at: '2026-01-01',
        },
      ])
    })
    renderPage()

    await user.type(await screen.findByLabelText('Nombre de plantilla'), 'Aprobaciones internas')
    await user.click(screen.getByRole('button', { name: 'Crear plantilla' }))
    await user.click(await screen.findByRole('button', { name: /Aprobaciones internas/ }))
    await user.type(screen.getByLabelText('Clave de etapa 1'), 'revision')
    await user.type(screen.getByLabelText('Nombre de etapa 1'), 'Revisión')
    const enabled = screen.getByRole('checkbox', { name: 'Activar esta etapa por defecto' })
    expect(enabled).toBeChecked()
    await user.click(enabled)
    await user.click(screen.getByRole('button', { name: 'Crear versión' }))

    expect(await screen.findByText(/Versión 1 creada/)).toBeInTheDocument()
    const createCall = fetchMock.mock.calls.find(
      ([input, init]) => init?.method === 'POST' && String(input).endsWith('/versions'),
    )
    expect(createCall?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer memory-token' }),
    )
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
      steps: [{ key: 'revision', name: 'Revisión', description: null, enabled_by_default: false }],
      transitions: [],
    })
    expect(screen.getByText(/no ejecuta flujos, no activa producción/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Consultar versión 1' }))
    expect(
      await screen.findByRole('heading', { name: 'Definición de versión 1' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Omitida por defecto')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/workflow-templates/template-1/versions/1'),
      expect.anything(),
    )
    fetchMock.mockRestore()
  })

  it('shows an explicit owner-only alert when the API denies access', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 403 }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /requiere rol de propietario global/i,
    )
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    vi.restoreAllMocks()
  })
})
