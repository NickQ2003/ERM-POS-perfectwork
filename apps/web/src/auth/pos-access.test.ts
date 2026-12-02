import { expect, it, vi } from 'vitest'

import { createPosAccess } from './pos-access'

it('uses only the POS session token to close the selected site session', async () => {
  const site = { id: 'site', name: 'Centro' }
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([site]))
    .mockResolvedValueOnce(
      Response.json({
        site,
        profile: 'Caja',
        expires_at: '2030-01-01T00:00:00Z',
        access_token: 'pos-token',
      }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const access = createPosAccess(fetcher)
  expect(await access.sites(new AbortController().signal)).toEqual([site])
  const session = await access.login({ siteId: site.id, email: 'a@example.test', password: 'test' })
  expect(session.profile).toBe('Caja')
  expect(session.expiresAt).toBe(Date.parse('2030-01-01T00:00:00Z'))
  await session.close()
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/pos/sites',
    '/api/v1/pos/auth/login',
    '/api/v1/pos/auth/logout',
  ])
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).site_id).toBe(site.id)
  expect(new Headers(fetcher.mock.calls[2][1]?.headers).get('Authorization')).toBe(
    'Bearer pos-token',
  )
})
