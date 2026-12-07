import { useCallback, useEffect, useState } from 'react'

import { AuthRequestError, useAuth } from '../auth/auth-context'
import './IdentityAdminPage.css'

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
type Permission = { id: string; resource: string; action: string; assignable: boolean }
type Page<T> = { items: T[]; total: number; limit: number; offset: number }
const PAGE_SIZE = 50
const SYSTEM_ROLES = new Set(['owner', 'owner_dev'])
const SERVICE_LABELS: Record<string, string> = {
  catalog: 'Catálogo',
  orders: 'Pedidos',
  inventory: 'Inventario',
  customers: 'Clientes',
  cash: 'Caja',
  bom: 'Recetas BOM',
  workflows: 'Flujos de trabajo',
  configuration: 'Configuración',
  reports: 'Informes',
  identity: 'Identidad',
  pos: 'Punto de venta',
  users: 'Usuarios',
  roles: 'Roles',
}
const PERMISSION_LABELS: Record<string, string> = {
  'catalog:read': 'Ver catálogo',
  'catalog:create': 'Crear productos',
  'catalog:update': 'Editar productos',
  'catalog:delete': 'Dar de baja productos',
  'catalog:prices': 'Configurar precios por empresa y canal',
  'catalog:visibility': 'Configurar visibilidad por empresa y canal',
  'catalog:images': 'Añadir y retirar imágenes de productos',
  'orders:read': 'Consultar pedidos',
  'orders:create': 'Crear pedidos',
  'orders:update': 'Editar pedidos',
  'orders:delete': 'Cancelar pedidos',
  'inventory:read': 'Consultar inventario',
  'inventory:create': 'Registrar movimientos de inventario',
  'inventory:reserve': 'Reservar existencias',
  'inventory:release': 'Liberar existencias reservadas',
  'inventory:update': 'Ajustar inventario',
  'inventory:delete': 'Anular movimientos de inventario',
  'customers:read': 'Consultar clientes',
  'customers:create': 'Registrar clientes',
  'customers:update': 'Editar clientes',
  'customers:delete': 'Dar de baja clientes',
  'cash:read': 'Consultar sesiones de caja',
  'cash:open': 'Abrir caja administrativa',
  'cash:close': 'Cerrar caja administrativa',
  'cash:create': 'Abrir sesiones de caja',
  'cash:update': 'Gestionar sesiones de caja',
  'cash:delete': 'Cerrar sesiones de caja',
  'reports:read': 'Ver informes',
  'reports:export': 'Exportar informes',
  'users:read': 'Consultar usuarios',
  'users:create': 'Crear usuarios',
  'users:update': 'Editar usuarios',
  'users:delete': 'Desactivar usuarios',
  'roles:read': 'Consultar roles',
  'roles:create': 'Crear roles',
  'roles:update': 'Editar roles',
  'roles:delete': 'Eliminar roles',
  'roles:manage_permissions': 'Conceder y revocar permisos de un rol',
  'bom:read': 'Consultar recetas de fabricación',
  'bom:manage': 'Crear y editar recetas de fabricación',
  'bom:simulate': 'Simular consumo de materiales',
  'workflows:read': 'Consultar plantillas y versiones',
  'workflows:manage': 'Crear plantillas y versiones',
  'configuration:read': 'Consultar empresas, titulares y ubicaciones',
  'configuration:manage': 'Gestionar empresas, titulares y ubicaciones',
  'pos:manage_sites': 'Crear y deshabilitar sedes',
  'pos:assign_profiles': 'Asignar y revocar perfiles de sede',
  'pos:configure_stock': 'Configurar titular y ubicación del inventario POS',
  'pos:read': 'Usar punto de venta',
  'pos:create': 'Registrar ventas',
}
const ACTION_LABELS: Record<string, string> = {
  read: 'Consultar',
  create: 'Crear',
  update: 'Editar',
  delete: 'Eliminar',
  manage: 'Administrar',
  export: 'Exportar',
}
const scopeLabel = (scopeType: string, scopeId?: string | null) =>
  scopeType === 'global'
    ? 'Todas las empresas'
    : scopeType === 'company'
      ? `Empresa asignada${scopeId ? ` (${scopeId})` : ''}`
      : scopeType === 'stage'
        ? `Etapa asignada${scopeId ? ` (${scopeId})` : ''}`
        : scopeType
const permissionLabel = (resource: string, action: string) =>
  PERMISSION_LABELS[`${resource}:${action}`] ??
  `${ACTION_LABELS[action] ?? action} ${SERVICE_LABELS[resource] ?? resource.toLowerCase()}`

export function IdentityAdminPage() {
  const { request: authenticatedRequest } = useAuth()
  const [tab, setTab] = useState<Tab>('roles')
  const [users, setUsers] = useState<User[]>([])
  const [roles, setRoles] = useState<Role[]>([])
  const [permissions, setPermissions] = useState<Permission[]>([])
  const [permissionIds, setPermissionIds] = useState<string[]>([])
  const [catalogReady, setCatalogReady] = useState(false)
  const [catalogDenied, setCatalogDenied] = useState(false)
  const [listDenied, setListDenied] = useState(false)
  const [createWithoutPermissions, setCreateWithoutPermissions] = useState(false)
  const [grantPermissionId, setGrantPermissionId] = useState('')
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
    function allowDenied<T>(promise: Promise<T>) {
      return promise.catch((reason: unknown) => {
        if (reason instanceof AuthRequestError && reason.status === 403) return null
        throw reason
      })
    }
    const [users, roles, permissions] = await Promise.all([
      tab === 'users' ? allowDenied(request<User[]>('/users')) : undefined,
      allowDenied(request<Role[]>('/roles')),
      allowDenied(request<Permission[]>('/permissions/catalog')),
    ])
    return { users, roles, permissions, listDenied: (tab === 'users' ? users : roles) === null }
  }, [request, tab])

  const applyTab = useCallback((data: Awaited<ReturnType<typeof fetchTab>>) => {
    setUsers(data.users ?? [])
    setRoles(data.roles ?? [])
    setPermissions(data.permissions ?? [])
    setCatalogReady(data.permissions !== null)
    setCatalogDenied(data.permissions === null)
    setListDenied(data.listDenied)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      applyTab(await fetchTab())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los datos.')
    } finally {
      setLoading(false)
    }
  }, [applyTab, fetchTab])

  useEffect(() => {
    let active = true
    async function refresh() {
      try {
        const data = await fetchTab()
        if (!active) return
        applyTab(data)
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
  }, [applyTab, fetchTab])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formElement = event.currentTarget
    const form = new FormData(formElement)
    const isUser = tab === 'users'
    const body = isUser
      ? {
          email: String(form.get('email')),
          password: String(form.get('password')),
          role_id: String(form.get('role_id')),
        }
      : {
          name: String(form.get('name')),
          description: String(form.get('description') || '') || null,
          permission_ids: permissionIds,
        }
    try {
      await request(isUser ? '/users' : '/roles', { method: 'POST', body: JSON.stringify(body) })
      formElement.reset()
      setPermissionIds([])
      setCreateWithoutPermissions(false)
      setMessage(isUser ? 'Usuario creado.' : 'Rol creado.')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar.')
    }
  }

  async function deactivate(user: User) {
    if (
      !window.confirm(
        `¿Dar de baja a ${user.email}? Se bloqueará el acceso y se revocarán sus sesiones de consola y POS.`,
      )
    )
      return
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

  async function addGrant(roleId: string) {
    if (!grantPermissionId) return
    try {
      await request(`/roles/${encodeURIComponent(roleId)}/permissions`, {
        method: 'POST',
        body: JSON.stringify({ permission_id: grantPermissionId, scope_type: 'global' }),
      })
      setGrantPermissionId('')
      setMessage('Permiso añadido al rol para todas las empresas.')
      await loadGrants(roleId, 0)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo añadir el permiso.')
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
    if (
      !window.confirm(
        `¿Eliminar el rol ${role.name}? Se eliminarán sus permisos; el servidor impedirá la baja si aún está asignado a usuarios.`,
      )
    )
      return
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
          Roles y permisos por servicio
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
          {catalogReady && (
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
                <label>
                  <span id="identity-user-role-label">Rol obligatorio</span>
                  <select
                    name="role_id"
                    aria-labelledby="identity-user-role-label"
                    aria-describedby="identity-user-role-help"
                    required
                    defaultValue=""
                    disabled={!roles.some((role) => !SYSTEM_ROLES.has(role.name))}
                  >
                    <option value="" disabled>
                      Selecciona un rol delegable…
                    </option>
                    {roles
                      .filter((role) => !SYSTEM_ROLES.has(role.name))
                      .map((role) => (
                        <option key={role.id} value={role.id}>
                          {role.name}
                        </option>
                      ))}
                  </select>
                  <small id="identity-user-role-help">
                    {roles.some((role) => !SYSTEM_ROLES.has(role.name))
                      ? 'El rol se asignará para todas las empresas.'
                      : 'Crea primero un rol en «Roles y permisos por servicio».'}
                  </small>
                </label>
                <button
                  className="button button--primary"
                  type="submit"
                  disabled={!roles.some((role) => !SYSTEM_ROLES.has(role.name))}
                >
                  Crear usuario
                </button>
              </form>
            </section>
          )}
          <section className="panel">
            <h2>Usuarios</h2>
            {loading ? (
              <p role="status">Cargando usuarios…</p>
            ) : listDenied ? (
              <p>Tu rol no permite consultar usuarios.</p>
            ) : users.length === 0 ? (
              <p>No hay usuarios para mostrar.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Correo</th>
                      {catalogReady && <th scope="col">Acciones</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((user) => (
                      <tr key={user.id}>
                        <th scope="row">{user.email}</th>
                        {catalogReady && (
                          <td className="identity-actions">
                            <label>
                              Asignar rol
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
                                {roles
                                  .filter((role) => !SYSTEM_ROLES.has(role.name))
                                  .map((role) => (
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
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {catalogReady && selectedUser && (
            <section className="panel" aria-live="polite">
              <h2>Roles asignados</h2>
              {detailLoading ? (
                <p role="status">Cargando asignaciones…</p>
              ) : assignments?.items.length ? (
                <>
                  <ul>
                    {assignments.items.map((item) => (
                      <li key={item.id}>
                        {item.role_name} — {scopeLabel(item.scope_type, item.scope_id)}{' '}
                        {!SYSTEM_ROLES.has(item.role_name) && (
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
                        )}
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
          {!catalogDenied && (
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
                    pattern="[a-z][a-z0-9_\-]*"
                    title="Minúsculas, números, guion o guion bajo; debe iniciar con letra."
                  />
                </label>
                <label>
                  Descripción
                  <input name="description" maxLength={500} />
                </label>
                <fieldset className="identity-permission-fieldset">
                  <legend>Capacidades por servicio</legend>
                  {!catalogReady ? (
                    <p role="status">
                      Cargando catálogo de permisos… No podrás crear el rol hasta que termine.
                    </p>
                  ) : (
                    <p>
                      Selecciona qué podrá hacer este rol. Las acciones reservadas solo están
                      disponibles para el propietario.
                    </p>
                  )}
                  {Array.from(new Set(permissions.map((permission) => permission.resource))).map(
                    (resource) => (
                      <fieldset key={resource}>
                        <legend>{SERVICE_LABELS[resource] ?? resource}</legend>
                        {permissions
                          .filter((permission) => permission.resource === resource)
                          .map((permission) => (
                            <label className="identity-permission" key={permission.id}>
                              <input
                                type="checkbox"
                                disabled={!permission.assignable || !catalogReady}
                                checked={permissionIds.includes(permission.id)}
                                onChange={(event) => {
                                  setCreateWithoutPermissions(false)
                                  setPermissionIds((current) =>
                                    event.target.checked
                                      ? [...current, permission.id]
                                      : current.filter((id) => id !== permission.id),
                                  )
                                }}
                              />
                              <span>{permissionLabel(permission.resource, permission.action)}</span>
                              {!permission.assignable && <small>Solo el propietario</small>}
                            </label>
                          ))}
                      </fieldset>
                    ),
                  )}
                  <label className="identity-permission identity-no-permissions">
                    <input
                      type="checkbox"
                      name="create_without_permissions"
                      checked={createWithoutPermissions}
                      disabled={!catalogReady || permissionIds.length > 0}
                      onChange={(event) => {
                        setCreateWithoutPermissions(event.target.checked)
                        if (event.target.checked) setPermissionIds([])
                      }}
                    />
                    <span>Crear sin permisos de consola</span>
                    <small>
                      Úsalo para cuentas que solo operarán desde el POS u otros accesos no
                      administrativos.
                    </small>
                  </label>
                </fieldset>
                <button
                  className="button button--primary"
                  type="submit"
                  disabled={
                    !catalogReady || (permissionIds.length === 0 && !createWithoutPermissions)
                  }
                >
                  Crear rol
                </button>
              </form>
            </section>
          )}
          <section className="panel">
            <h2>Roles disponibles</h2>
            {loading ? (
              <p role="status">Cargando roles…</p>
            ) : listDenied ? (
              <p>Tu rol no permite consultar roles.</p>
            ) : roles.length === 0 ? (
              <p>No hay roles para mostrar.</p>
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Nombre</th>
                      <th scope="col">Descripción</th>
                      {catalogReady && <th scope="col">Acciones</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {roles.map((role) => (
                      <tr key={role.id}>
                        <th scope="row">{role.name}</th>
                        <td>{role.description || 'Sin descripción'}</td>
                        {catalogReady && (
                          <td className="identity-actions">
                            {SYSTEM_ROLES.has(role.name) ? (
                              'Rol reservado'
                            ) : (
                              <>
                                <button type="button" onClick={() => void editRole(role)}>
                                  Editar descripción
                                </button>
                                <button type="button" onClick={() => void deleteRole(role)}>
                                  Eliminar
                                </button>
                                <button type="button" onClick={() => void loadGrants(role.id)}>
                                  Permisos de {role.name}
                                </button>
                              </>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          {catalogReady && selectedRole && (
            <section className="panel" aria-live="polite">
              <h2>Permisos del rol</h2>
              {detailLoading ? (
                <p role="status">Cargando permisos…</p>
              ) : grants ? (
                <>
                  {grants.items.length === 0 && <p>Este rol aún no tiene permisos.</p>}
                  <form
                    className="identity-actions identity-add-grant"
                    onSubmit={(event) => {
                      event.preventDefault()
                      void addGrant(selectedRole)
                    }}
                  >
                    <label>
                      Añadir permiso al rol
                      <select
                        value={grantPermissionId}
                        required
                        onChange={(event) => setGrantPermissionId(event.target.value)}
                      >
                        <option value="">Selecciona una capacidad delegable…</option>
                        {permissions
                          .filter(
                            (permission) =>
                              permission.assignable &&
                              !grants.items.some(
                                (grant) =>
                                  grant.resource === permission.resource &&
                                  grant.action === permission.action,
                              ),
                          )
                          .map((permission) => (
                            <option key={permission.id} value={permission.id}>
                              {permissionLabel(permission.resource, permission.action)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button type="submit" disabled={!grantPermissionId}>
                      Añadir permiso
                    </button>
                  </form>
                  {grants.items.length > 0 && (
                    <ul>
                      {grants.items.map((item) => (
                        <li key={item.id}>
                          {permissionLabel(item.resource, item.action)} —{' '}
                          {scopeLabel(item.scope_type)}{' '}
                          {permissions.some(
                            (permission) =>
                              !permission.assignable &&
                              permission.resource === item.resource &&
                              permission.action === item.action,
                          ) && (
                            <small>Concesión anterior; no se ofrece para roles nuevos.</small>
                          )}{' '}
                          <button
                            type="button"
                            onClick={() =>
                              void revoke(
                                `/roles/${encodeURIComponent(selectedRole)}/permissions/${encodeURIComponent(item.id)}`,
                                `el permiso «${permissionLabel(item.resource, item.action)}»`,
                                () => loadGrants(selectedRole, grants.offset),
                              )
                            }
                          >
                            Revocar
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {grants.items.length > 0 &&
                    pagination(grants, (offset) => void loadGrants(selectedRole, offset))}
                </>
              ) : null}
            </section>
          )}
        </>
      )}
    </div>
  )
}
