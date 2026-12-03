import { env } from '../config/env'
import type { PosAccess } from '../pages/PosPage'
import { createPosCashAccess } from './pos-cash'
import { createPosDraftsAccess } from './pos-drafts'
import { createPosRequest } from './pos-request'

export function createPosAccess(fetcher = globalThis.fetch): PosAccess {
  const url = `${env.apiBaseUrl}/pos`
  return {
    async sites(signal) {
      const response = await fetcher(`${url}/sites`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('No se pudieron consultar las sedes.')
      return response.json()
    },
    async login({ siteId, email, password }) {
      const response = await fetcher(`${url}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site_id: siteId, email, password }),
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      })
      if (!response.ok) throw new Error('No se pudo iniciar sesión POS.')
      const { access_token: token, expires_at, site, profile } = await response.json()
      if (typeof token !== 'string' || !token) throw new Error('Sesión POS no válida.')
      const send = createPosRequest(url, token, fetcher)
      return {
        site,
        profile,
        expiresAt: Date.parse(expires_at),
        cash: createPosCashAccess(send),
        drafts: createPosDraftsAccess(send),
        async close() {
          const result = await fetcher(`${url}/auth/logout`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(10_000),
            cache: 'no-store',
          })
          if (!result.ok && result.status !== 401) throw new Error('No se confirmó el cierre POS.')
        },
      }
    },
  }
}

export const posAccess = createPosAccess()
