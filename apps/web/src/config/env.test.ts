import { describe, expect, it } from 'vitest'

import { resolveEnv } from './env'

describe('resolveEnv', () => {
  it('usa valores por defecto cuando no hay variables configuradas', () => {
    expect(resolveEnv({})).toEqual({
      appName: 'AdminGranFormato',
      apiBaseUrl: '/api/v1',
    })
  })

  it('toma el nombre y acepta una ruta de API same-origin', () => {
    expect(
      resolveEnv({
        VITE_APP_NAME: 'Consola AGF',
        VITE_API_BASE_URL: '/api/v1',
      }),
    ).toEqual({
      appName: 'Consola AGF',
      apiBaseUrl: '/api/v1',
    })
  })

  it.each([
    '//evil.example/api/v1',
    'https://evil.example/api/v1',
    'http://localhost:8000/api/v1',
    'https://user:pass@example.com/api/v1',
    'javascript:alert(1)',
    '/\\evil.example/api/v1',
  ])('rechaza una URL API no same-origin: %s', (apiBaseUrl) => {
    expect(() => resolveEnv({ VITE_API_BASE_URL: apiBaseUrl })).toThrow(
      'VITE_API_BASE_URL debe ser una ruta same-origin que comience con una sola barra (/).',
    )
  })

  it('descarta variables vacías o con solo espacios', () => {
    expect(resolveEnv({ VITE_APP_NAME: '   ', VITE_API_BASE_URL: '' })).toEqual({
      appName: 'AdminGranFormato',
      apiBaseUrl: '/api/v1',
    })
  })

  it('ignora valores que no son texto', () => {
    expect(resolveEnv({ VITE_APP_NAME: 42, VITE_API_BASE_URL: false })).toEqual({
      appName: 'AdminGranFormato',
      apiBaseUrl: '/api/v1',
    })
  })
})
