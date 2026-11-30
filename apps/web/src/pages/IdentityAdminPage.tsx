import { useCallback, useEffect, useState } from 'react'

import { useAuth } from '../auth/auth-context'

type User = { id: string; email: string }
type Role = { id: string; name: string; description: string | null }
type Tab = 'users' | 'roles'
type UserAssignment = {
  id: string
  role_id: string
  role_name: string
  scope_type: string
  scope_id: string | null
}
type RoleGrant = { id: string; resource: string; action: string; scope_type: string }
type Page<T> = { items: T[]; total: number; limit: number; offset: number }
const PAGE_SIZE = 50

export function IdentityAdminPage() {
  const { request: authenticatedRequest } = useAuth()
  const [tab, setTab] = useState<Tab>('users')
  const [users, setUsers] = useState<User[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedUser, setSelectedUser] = useState<string | null>(null)
  const [selectedRole, setSelectedRole] = useState<string | null>(null)
  const [assignments, setAssignments] = useState<Page<UserAssignment> | null>(null)
  const [grants, setGrants] = useState<Page<RoleGrant> | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)

  const request = useCallback(
    <T,>(path: string, init: RequestInit = {}) => authenticatedRequest<T>(path, init),
    [authenticatedRequest],
  )

  const fetchTab = useCallback(async () => {
    if (tab === 'users') {
      const [userList, roleList] = await Promise.all([request('/users'), request('/roles')])
      return { users: userList as User[], roles: roleList as Role[] }
    }
    return { roles: (await request('/roles')) as Role[] }
  }, [request, tab])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await fetchTab()
      if (data.users) setUsers(data.users)
      if (data.roles) setRoles(data.roles)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los datos.')
    } finally {
      setLoading(false)
    }
  }, [fetchTab])

  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const data = await fetchTab()
        if (!active) return
        if (data.users) setUsers(data.users)
        if (data.roles) setRoles(data.roles)
        setError('')
      } catch (reason) {
        if (active)
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los datos.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void refresh()
    return () => {
      active = false
    }
  }, [fetchTab])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const isUser = tab === 'users'
    const body = isUser
      ? { email: String(form.get('email')), password: String(form.get('password')) }
      : {
          name: String(form.get('name')),
          description: String(form.get('description') || '') || null,
        }
    try {
      await request(isUser ? '/users' : '/roles', { method: 'POST', body: JSON.stringify(body) })
      formElement.reset()
      setMessage(isUser ? 'Usuario creado.' : 'Rol creado.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar.')
    }
  }

  async function deactivate(user: User) {
    if (!window.confirm(`¿Desactivar la cuenta de ${user.email}?`)) return
    try {
      await request(`/users/${user.id}`, { method: 'DELETE' })
      setMessage(`Cuenta de ${user.email} desactivada.`)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo desactivar.')
    }
  }

  async function assign(userId: string, roleId: string) {
    try {
      await request(`/users/${userId}/roles`, {
        method: 'POST',
        body: JSON.stringify({ role_id: roleId, scope_type: 'global', scope_id: null }),
      })
      setMessage('Rol global asignado.')
      if (selectedUser === userId) await loadAssignments(userId, assignments?.offset ?? 0)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo asignar el rol.')
    }
  }

  async function loadAssignments(userId: string, offset = 0) {
    setSelectedUser(userId)
    setSelectedRole(null)
    setDetailLoading(true)
    setError('')
    try {
      setAssignments(
        (await request(
          `/users/${encodeURIComponent(userId)}/roles?limit=${PAGE_SIZE}&offset=${offset}`,
        )) as Page<UserAssignment>,
      )
    } catch (reason) {
      setAssignments(null)
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las asignaciones.')
    } finally {
      setDetailLoading(false)
    }
  }

  async function loadGrants(roleId: string, offset = 0) {
    setSelectedRole(roleId)
    setSelectedUser(null)
    setDetailLoading(true)
    setError('')
    try {
      setGrants(
        (await request(
          `/roles/${encodeURIComponent(roleId)}/permissions?limit=${PAGE_SIZE}&offset=${offset}`,
        )) as Page<RoleGrant>,
      )
    } catch (reason) {
      setGrants(null)
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los permisos.')
    } finally {
      setDetailLoading(false)
    }
  }

  async function revoke(path: string, label: string, reload: () => Promise<void>) {
    if (!window.confirm(`¿Revocar ${label}?`)) return
    try {
      await request(path, { method: 'DELETE' })
      setMessage('Acceso revocado.')
      await reload()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo revocar el acceso.')
    }
  }

  function pagination<T>(page: Page<T> | null, onPage: (offset: number) => void) {
    if (!page) return null
    return (
      <div className="identity-actions" aria-label="Paginación">
        <span>
          {page.offset + 1}–{Math.min(page.offset + page.items.length, page.total)} de {page.total}
        </span>
        <button
          type="button"
          disabled={page.offset === 0}
          onClick={() => onPage(Math.max(0, page.offset - page.limit))}
        >
          Anterior
        </button>
        <button
          type="button"
          disabled={page.offset + page.limit >= page.total}
          onClick={() => onPage(page.offset + page.limit)}
        >
          Siguiente
        </button>
      </div>
    )
  }

  async function editRole(role: Role) {
    const description = window.prompt(`Descripción para ${role.name}`, role.description ?? '')
    if (description === null) return
    try {
      await request(`/roles/${role.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ description: description || null }),
      })
      setMessage(`Rol ${role.name} actualizado.`)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el rol.')
    }
  }

  async function deleteRole(role: Role) {
    if (!window.confirm(`¿Eliminar el rol ${role.name}?`)) return
    try {
      await request(`/roles/${role.id}`, { method: 'DELETE' })
      setMessage(`Rol ${role.name} eliminado.`)
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo eliminar el rol.')
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <p className="eyebrow">Administración</p>
        <h1>Usuarios y roles</h1>
        <p className="lead">
          Gestiona cuentas y roles. Cada acción se valida en el servidor según tus permisos.
        </p>
      </header>
      <div className="identity-tabs" role="tablist" aria-label="Administración de identidad">
        <button
          role="tab"
          aria-selected={tab === 'users'}
          onClick={() => {
            setTab('users')
            setMessage('')
          }}
        >
          Usuarios
        </button>
        <button
          role="tab"
          aria-selected={tab === 'roles'}
          onClick={() => {
            setTab('roles')
            setMessage('')
          }}
        >
          Roles
        </button>
      </div>
      {error && (
        <div className="notice notice--error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Reintentar
          </button>
        </div>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {tab === 'users' ? (
        <>
          <section className="panel">
            <h2>Crear usuario</h2>
            <form className="identity-form" onSubmit={submit}>
              <label>
                Correo electrónico
                <input name="email" type="email" required minLength={3} maxLength={320} />
              </label>
              <label>
                Contraseña inicial
                <input
                  name="password"
                  type="password"
                  required
                  minLength={12}
                  maxLength={1024}
                  autoComplete="new-password"
                />
                <small>
                  Se envía al servidor para crear la cuenta; nunca se muestra ni se conserva.
                </small>
              </label>
              <button className="button button--primary" type="submit">
                Crear usuario
              </button>
            </form>
          </section>
          <section className="panel">
            <h2>Usuarios</h2>
            {loading ? (
              <p role="status">Cargando usuarios…</p>
            ) : users.length === 0 ? (
              <p>No hay usuarios para mostrar.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Correo</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id}>
                        <th scope="row">{user.email}</th>
                        <td className="identity-actions">
                          <label>
                            Asignar rol global
                            <select
                              aria-label={`Rol para ${user.email}`}
                              defaultValue=""
                              onChange={(event) => {
                                if (event.target.value) void assign(user.id, event.target.value)
                              }}
                            >
                              <option value="" disabled>
                                Seleccionar…
                              </option>
                              {roles.map((role) => (
                                <option key={role.id} value={role.id}>
                                  {role.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button type="button" onClick={() => void deactivate(user)}>
                            Desactivar
                          </button>
                          <button type="button" onClick={() => void loadAssignments(user.id)}>
                            Asignaciones de {user.email}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {selectedUser && (
            <section className="panel" aria-live="polite">
              <h2>Roles asignados</h2>
              {detailLoading ? (
                <p role="status">Cargando asignaciones…</p>
              ) : assignments?.items.length ? (
                <>
                  <ul>
                    {assignments.items.map((item) => (
                      <li key={item.id}>
                        {item.role_name} — {item.scope_type}
                        {item.scope_id ? ` (${item.scope_id})` : ''}{' '}
                        <button
                          type="button"
                          onClick={() =>
                            void revoke(
                              `/users/${encodeURIComponent(selectedUser)}/roles/${encodeURIComponent(item.id)}`,
                              `la asignación ${item.role_name}`,
                              () => loadAssignments(selectedUser, assignments.offset),
                            )
                          }
                        >
                          Revocar
                        </button>
                      </li>
                    ))}
                  </ul>
                  {pagination(assignments, (offset) => void loadAssignments(selectedUser, offset))}
                </>
              ) : !detailLoading ? (
                <p>No hay asignaciones para mostrar.</p>
              ) : null}
            </section>
          )}
        </>
      ) : (
        <>
          <section className="panel">
            <h2>Crear rol</h2>
            <form className="identity-form" onSubmit={submit}>
              <label>
                Nombre
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={100}
                  pattern="[a-z][a-z0-9_-]*"
                  title="Minúsculas, números, guion o guion bajo; debe iniciar con letra."
                />
              </label>
              <label>
                Descripción
                <input name="description" maxLength={500} />
              </label>
              <button className="button button--primary" type="submit">
                Crear rol
              </button>
            </form>
          </section>
          <section className="panel">
            <h2>Roles disponibles</h2>
            {loading ? (
              <p role="status">Cargando roles…</p>
            ) : roles.length === 0 ? (
              <p>No hay roles para mostrar.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Nombre</th>
                      <th scope="col">Descripción</th>
                      <th scope="col">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roles.map((role) => (
                      <tr key={role.id}>
                        <th scope="row">{role.name}</th>
                        <td>{role.description || 'Sin descripción'}</td>
                        <td className="identity-actions">
                          <button type="button" onClick={() => void editRole(role)}>
                            Editar descripción
                          </button>
                          <button type="button" onClick={() => void deleteRole(role)}>
                            Eliminar
                          </button>
                          <button type="button" onClick={() => void loadGrants(role.id)}>
                            Permisos de {role.name}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {selectedRole && (
            <section className="panel" aria-live="polite">
              <h2>Permisos del rol</h2>
              {detailLoading ? (
                <p role="status">Cargando permisos…</p>
              ) : grants?.items.length ? (
                <>
                  <ul>
                    {grants.items.map((item) => (
                      <li key={item.id}>
                        {item.resource}:{item.action} — {item.scope_type}{' '}
                        <button
                          type="button"
                          onClick={() =>
                            void revoke(
                              `/roles/${encodeURIComponent(selectedRole)}/permissions/${encodeURIComponent(item.id)}`,
                              `el permiso ${item.resource}:${item.action}`,
                              () => loadGrants(selectedRole, grants.offset),
                            )
                          }
                        >
                          Revocar
                        </button>
                      </li>
                    ))}
                  </ul>
                  {pagination(grants, (offset) => void loadGrants(selectedRole, offset))}
                </>
              ) : !detailLoading ? (
                <p>No hay permisos para mostrar.</p>
              ) : null}
            </section>
          )}
        </>
      )}
    </div>
  )
}
