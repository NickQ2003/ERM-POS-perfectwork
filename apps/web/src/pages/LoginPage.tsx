import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../auth/auth-context'

export function LoginPage() {
  const { login, loading, error } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const location = useLocation()
  const destination =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname ?? '/app'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await login(email, password)) navigate(destination, { replace: true })
  }

  return (
    <main className="page page--centered">
      <section className="panel login-panel" aria-labelledby="login-title">
        <h1 id="login-title">Iniciar sesión</h1>
        <form onSubmit={submit}>
          <label htmlFor="email">Correo</label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="password">Contraseña</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <button className="button button--primary" type="submit" disabled={loading}>
            {loading ? 'Ingresando…' : 'Iniciar sesión'}
          </button>
        </form>
      </section>
    </main>
  )
}
