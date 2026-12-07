import { useCallback, useMemo, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'

import { env } from '../config/env'
import { AuthContext, AuthRequestError, useAuth } from './auth-context'

type User = { id: string; email: string }

function errorMessage(body: unknown, fallback: string) {
  if (
    typeof body === 'object' &&
    body !== null &&
    'detail' in body &&
    typeof body.detail === 'string'
  ) {
    return body.detail
  }
  return fallback
}

async function readResponse(response: Response) {
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok)
    throw new Error(errorMessage(body, `Error de autenticación (${response.status})`))
  return body
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const sessionGeneration = useRef(0)
  const tokenRef = useRef<string | null>(null)

  const clearSession = useCallback((generation: number) => {
    if (sessionGeneration.current !== generation) return
    sessionGeneration.current += 1
    tokenRef.current = null
    setToken(null)
    setUser(null)
  }, [])

  const request = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      if (
        !path.startsWith('/') ||
        path.startsWith('//') ||
        path.includes('\\') ||
        /^[a-z][a-z\d+.-]*:/i.test(path)
      )
        throw new Error('La ruta del request debe ser relativa a la API.')
      const generation = sessionGeneration.current
      const currentToken = tokenRef.current
      if (!currentToken) throw new Error('Inicia sesión para realizar esta operación.')
      const requestHeaders = new Headers(init.headers)
      requestHeaders.delete('authorization')
      const headers = Object.fromEntries(requestHeaders.entries())
      headers.Authorization = `Bearer ${currentToken}`
      if (init.body && !requestHeaders.has('content-type'))
        headers['Content-Type'] = init.body instanceof Blob ? init.body.type : 'application/json'
      const response = await fetch(`${env.apiBaseUrl}${path}`, {
        ...init,
        credentials: 'same-origin',
        headers,
      })
      if (response.status === 401) {
        if (currentToken && sessionGeneration.current === generation) clearSession(generation)
        throw new Error('La sesión venció o no es válida. Inicia sesión nuevamente.')
      }
      if (!response.ok) {
        const message =
          response.status === 403
            ? 'Acceso denegado: requiere rol de propietario global.'
            : response.status === 422
              ? 'Revisa los campos e inténtalo nuevamente.'
              : `No se pudo completar la operación (${response.status}).`
        throw new AuthRequestError(message, response.status)
      }
      if (response.status === 204) return null as T
      const contentType = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
      if (contentType === 'image/png' || contentType === 'image/jpeg')
        return (await response.blob()) as T
      return (await response.json()) as T
    },
    [clearSession],
  )

  const login = useCallback(async (email: string, password: string): Promise<boolean> => {
    const generation = ++sessionGeneration.current
    setLoading(true)
    setError(null)
    try {
      const payload = (await readResponse(
        await fetch(`${env.apiBaseUrl}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        }),
      )) as { access_token: string; token_type: string }
      if (payload.token_type.toLowerCase() !== 'bearer' || !payload.access_token)
        throw new Error('Respuesta de login inválida')
      const me = (await readResponse(
        await fetch(`${env.apiBaseUrl}/auth/me`, {
          headers: { Authorization: `Bearer ${payload.access_token}` },
        }),
      )) as User
      if (sessionGeneration.current !== generation) return false
      tokenRef.current = payload.access_token
      setToken(payload.access_token)
      setUser(me)
      return true
    } catch (reason) {
      if (sessionGeneration.current === generation) {
        tokenRef.current = null
        setToken(null)
        setUser(null)
        setError(
          reason instanceof Error && reason.message ? reason.message : 'No se pudo iniciar sesión',
        )
      }
      return false
    } finally {
      if (sessionGeneration.current === generation) setLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    const currentToken = tokenRef.current
    const generation = ++sessionGeneration.current
    setLoading(true)
    setError(null)
    try {
      if (currentToken) {
        const response = await fetch(`${env.apiBaseUrl}/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${currentToken}` },
        })
        if (!response.ok) throw new Error(`No se pudo confirmar la revocación (${response.status})`)
      }
    } catch (reason) {
      if (sessionGeneration.current === generation)
        setError(
          `La sesión se cerró localmente, pero no se pudo confirmar la revocación. ${reason instanceof Error ? reason.message : 'Error de red.'}`,
        )
    } finally {
      if (sessionGeneration.current === generation) {
        sessionGeneration.current += 1
        tokenRef.current = null
        setToken(null)
        setUser(null)
        setLoading(false)
      }
    }
  }, [])

  const value = useMemo(
    () => ({ user, token, loading, error, login, logout, request }),
    [user, token, loading, error, login, logout, request],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function ProtectedRoute() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading && !user) return <p role="status">Verificando sesión…</p>
  return user ? <Outlet /> : <Navigate to="/login" replace state={{ from: location }} />
}
