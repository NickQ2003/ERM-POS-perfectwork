import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { PosPage } from './PosPage'

it('keeps POS unavailable without a dedicated access adapter', () => {
  render(<PosPage />)
  expect(screen.getByText('El acceso POS por sede aún no está disponible.')).toBeVisible()
  expect(screen.queryByLabelText('Contraseña')).not.toBeInTheDocument()
})

it('requires a site and fresh credentials to change the profile of the same account', async () => {
  const user = userEvent.setup()
  const sites = [
    { id: 'one', name: 'Sede uno' },
    { id: 'two', name: 'Sede dos' },
  ]
  const close = vi.fn(async () => {})
  const login = vi.fn(async ({ siteId }: { siteId: string }) => ({
    site: sites.find((site) => site.id === siteId)!,
    profile: siteId === 'one' ? 'Caja' : 'Supervisión',
    expiresAt: Date.now() + 60_000,
    close,
  }))
  render(<PosPage access={{ sites: async () => sites, login }} />)
  const submit = () => user.click(screen.getByRole('button', { name: 'Iniciar sesión POS' }))
  async function fill() {
    await user.type(screen.getByLabelText('Correo'), 'pos@example.test')
    await user.type(screen.getByLabelText('Contraseña'), 'ficticia')
  }
  await screen.findByLabelText('Sede de origen')
  await fill()
  await submit()
  expect(login).not.toHaveBeenCalled()
  await user.selectOptions(screen.getByLabelText('Sede de origen'), 'one')
  await submit()
  expect(await screen.findByText('Perfil: Caja')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Cerrar sesión o cambiar de sede' }))
  expect(close).toHaveBeenCalledOnce()
  expect(screen.getByLabelText('Contraseña')).toHaveValue('')
  expect(screen.getByLabelText('Sede de origen')).toHaveValue('')
  await user.selectOptions(screen.getByLabelText('Sede de origen'), 'two')
  await fill()
  await submit()
  expect(await screen.findByText('Perfil: Supervisión')).toBeVisible()
})
