import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'

import { PosCashError } from '../auth/pos-cash'
import type { PosCashSession } from '../auth/pos-cash'
import { PosCashPanel } from './PosCashPanel'

it('declares an opening and a closing for the cash session returned by the server', async () => {
  const user = userEvent.setup()
  const opened: PosCashSession = {
    id: 'session-1',
    status: 'open',
    opening_amount: '120.50',
    opened_at: '2026-12-02T12:00:00Z',
    closing_amount: null,
    closed_at: null,
  }
  const closed: PosCashSession = {
    ...opened,
    status: 'closed',
    closing_amount: '130.25',
    closed_at: '2026-12-02T20:00:00Z',
  }
  const cash = {
    list: vi
      .fn()
      .mockResolvedValueOnce({ items: [] })
      .mockResolvedValueOnce({ items: [opened] })
      .mockResolvedValueOnce({ items: [closed] }),
    open: vi.fn().mockResolvedValue(opened),
    close: vi.fn().mockResolvedValue(closed),
  }
  render(<PosCashPanel cash={cash} onExpired={vi.fn()} />)
  await user.type(await screen.findByLabelText('Importe declarado al abrir (COP)'), '120.50')
  await user.click(screen.getByRole('button', { name: 'Registrar apertura' }))
  expect(cash.open).toHaveBeenCalledWith('120.50', expect.any(String))

  await user.type(await screen.findByLabelText('Importe declarado al cierre (COP)'), '130.25')
  await user.click(screen.getByRole('button', { name: 'Registrar cierre' }))
  expect(cash.close).toHaveBeenCalledWith(opened.id, '130.25', expect.any(String))
  expect(await screen.findByText('Sin caja abierta')).toBeVisible()
})

it('does not show write actions when the profile lacks cash permissions', async () => {
  const cash = {
    list: vi.fn().mockRejectedValue(new PosCashError(403)),
    open: vi.fn(),
    close: vi.fn(),
  }
  render(<PosCashPanel cash={cash} onExpired={vi.fn()} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Tu perfil no tiene acceso')
  expect(screen.queryByRole('button', { name: 'Registrar apertura' })).not.toBeInTheDocument()
})
