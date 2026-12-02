import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'

type Site = { id: string; name: string }
type Session = { site: Site; profile: string; expiresAt: number; close: () => Promise<void> }
export type PosAccess = {
  sites: (signal: AbortSignal) => Promise<Site[]>
  login: (input: { siteId: string; email: string; password: string }) => Promise<Session>
}

export function PosPage({ access }: { access?: PosAccess }) {
  return (
    <main className="page">
      <section className="panel">
        <h1>Punto de venta</h1>
        {access ? (
          <PosLogin access={access} />
        ) : (
          <p>El acceso POS por sede aún no está disponible.</p>
        )}
      </section>
    </main>
  )
}

function PosLogin({ access }: { access: PosAccess }) {
  const [sites, setSites] = useState<Site[] | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void access.sites(controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setSites(result)
      },
      () => {
        if (!controller.signal.aborted) setError('No se pudieron consultar las sedes.')
      },
    )
    return () => controller.abort()
  }, [access])

  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(
      () => {
        setSession(null)
        setError('La sesión POS venció. Inicia sesión nuevamente.')
      },
      Math.max(0, session.expiresAt - Date.now()),
    )
    return () => window.clearTimeout(timer)
  }, [session])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = event.currentTarget
    const data = new FormData(form)
    const siteId = String(data.get('site') ?? '')
    if (!sites?.some((site) => site.id === siteId)) return
    setPending(true)
    setError('')
    try {
      const result = await access.login({
        siteId,
        email: String(data.get('email') ?? ''),
        password: String(data.get('password') ?? ''),
      })
      if (result.site.id !== siteId || !(result.expiresAt > Date.now())) {
        await result.close()
        throw new Error('Sesión no válida')
      }
      setSession(result)
    } catch {
      setError('No se pudo iniciar sesión en esta sede. Verifica tus credenciales y acceso.')
    } finally {
      form.reset()
      setPending(false)
    }
  }

  async function logout(active: Session) {
    setPending(true)
    setSession(null)
    setError('')
    try {
      await active.close()
    } catch {
      setError('Se cerró el acceso local, pero no se pudo confirmar el cierre en el servidor.')
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {session ? (
        <>
          <p>Sede: {session.site.name}</p>
          <p>Perfil: {session.profile}</p>
          <button type="button" onClick={() => void logout(session)}>
            Cerrar sesión o cambiar de sede
          </button>
        </>
      ) : !sites ? (
        !error && <p role="status">Consultando sedes…</p>
      ) : sites.length === 0 ? (
        <p>No hay sedes POS disponibles.</p>
      ) : (
        <form className="identity-form" onSubmit={(event) => void login(event)}>
          <fieldset disabled={pending}>
            <label>
              Sede de origen
              <select name="site" required defaultValue="">
                <option value="">Seleccionar sede…</option>
                {sites.map((site) => (
                  <option key={site.id} value={site.id}>
                    {site.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Correo
              <input name="email" type="email" autoComplete="username" required />
            </label>
            <label>
              Contraseña
              <input name="password" type="password" autoComplete="current-password" required />
            </label>
            <button type="submit">Iniciar sesión POS</button>
          </fieldset>
        </form>
      )}
    </>
  )
}
