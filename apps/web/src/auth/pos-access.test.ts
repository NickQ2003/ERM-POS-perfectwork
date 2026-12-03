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
    .mockResolvedValueOnce(Response.json({ items: [], limit: 20, offset: 0 }))
    .mockResolvedValueOnce(
      Response.json({ id: 'draft-1', status: 'draft', created_at: '2030-01-01', items: [] }),
    )
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const access = createPosAccess(fetcher)
  expect(await access.sites(new AbortController().signal)).toEqual([site])
  const session = await access.login({ siteId: site.id, email: 'a@example.test', password: 'test' })
  expect(session.profile).toBe('Caja')
  expect(session.expiresAt).toBe(Date.parse('2030-01-01T00:00:00Z'))
  const items = [{ variant_id: 'variant-1', quantity: '1.250000' }]
  expect(await session.drafts?.catalog(0, new AbortController().signal)).toEqual({
    items: [],
    limit: 20,
    offset: 0,
  })
  expect((await session.drafts?.create(items, 'draft-key'))?.id).toBe('draft-1')
  await session.close()
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    '/api/v1/pos/sites',
    '/api/v1/pos/auth/login',
    '/api/v1/pos/inventory/catalog?limit=20&offset=0',
    '/api/v1/pos/orders',
    '/api/v1/pos/auth/logout',
  ])
  expect(JSON.parse(String(fetcher.mock.calls[1][1]?.body)).site_id).toBe(site.id)
  expect(JSON.parse(String(fetcher.mock.calls[3][1]?.body))).toEqual({ items })
  expect(new Headers(fetcher.mock.calls[3][1]?.headers).get('Idempotency-Key')).toBe('draft-key')
  expect(new Headers(fetcher.mock.calls[4][1]?.headers).get('Authorization')).toBe(
    'Bearer pos-token',
  )
})
