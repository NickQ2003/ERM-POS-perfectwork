import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { AdminModule } from '../app/modules'
import { ModulePage } from './ModulePage'

const modulo: AdminModule = {
  path: 'ventas',
  label: 'Ventas',
  title: 'Ventas',
  summary: 'Ventas desde stock.',
  plannedIn: 'Sprint 3',
}

describe('ModulePage', () => {
  it('muestra el título y el resumen del módulo', () => {
    render(<ModulePage module={modulo} />)

    expect(screen.getByRole('heading', { level: 1, name: 'Ventas' })).toBeInTheDocument()
    expect(screen.getByText(/ventas desde stock/i)).toBeInTheDocument()
  })

  it('deja claro que la pantalla es una estructura vacía y en qué sprint se implementa', () => {
    render(<ModulePage module={modulo} />)

    expect(screen.getByText(/interfaz vacía/i)).toBeInTheDocument()
    expect(screen.getByText(/sprint 3/i)).toBeInTheDocument()
  })

  it('no presenta datos de negocio ficticios', () => {
    render(<ModulePage module={modulo} />)

    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByText(/\d+\s+unidades/i)).not.toBeInTheDocument()
  })
})
