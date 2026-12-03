import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'
import { AccessLayout } from '../layouts/AccessLayout'

export function LoginPage() {
  const { login, loading, error } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: { pathname: string; search: string } } | null)?.from
  const pathname = from?.pathname
  const destination =
    pathname === '/app' || pathname?.startsWith('/app/')
      ? `${pathname}${from?.search ?? ''}`
      : '/app'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await login(email, password)) navigate(destination, { replace: true })
  }

  return (
    <AccessLayout title="Iniciar sesión" context="Consola administrativa">
      <form className="access-form" onSubmit={submit}>
        <label>
          Correo
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label>
          Contraseña
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && (
          <p className="notice notice--error" role="alert">
            {error}
          </p>
        )}
        <button className="button button--primary" type="submit" disabled={loading}>
          {loading ? 'Ingresando…' : 'Iniciar sesión'}
        </button>
      </form>
    </AccessLayout>
  )
}
