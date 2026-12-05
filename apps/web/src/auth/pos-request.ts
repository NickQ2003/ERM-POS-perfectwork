export function createPosRequest(url: string, token: string, fetcher: typeof fetch) {
  return async function send<T>(
    path: string,
    options: {
      signal?: AbortSignal
      mutation?: { body: object; key: string; method?: 'PUT' }
    },
    onError: (status: number) => Error,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(15_000)
    const { signal, mutation } = options
    const response = await fetcher(`${url}${path}`, {
      method: mutation ? (mutation.method ?? 'POST') : 'GET',
      ...(mutation ? { body: JSON.stringify(mutation.body) } : {}),
      headers: {
        Authorization: `Bearer ${token}`,
        ...(mutation
          ? { 'Content-Type': 'application/json', 'Idempotency-Key': mutation.key }
          : {}),
      },
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: 'no-store',
    })
    if (!response.ok) throw onError(response.status)
    return response.json()
  }
}

export type PosRequest = ReturnType<typeof createPosRequest>
