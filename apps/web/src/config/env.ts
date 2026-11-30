export type EnvSource = Record<string, unknown>

export type AppEnv = {
  appName: string
  apiBaseUrl: string
}

const DEFAULT_APP_NAME = 'AdminGranFormato'
const DEFAULT_API_BASE_URL = '/api/v1'
const INVALID_API_BASE_URL =
  'VITE_API_BASE_URL debe ser una ruta same-origin que comience con una sola barra (/).'

function readString(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined
  }

  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

function readApiBaseUrl(value: unknown): string {
  const apiBaseUrl = readString(value) ?? DEFAULT_API_BASE_URL

  if (!apiBaseUrl.startsWith('/') || apiBaseUrl.startsWith('//') || apiBaseUrl.includes('\\')) {
    throw new Error(INVALID_API_BASE_URL)
  }

  return apiBaseUrl
}

/**
 * Convierte las variables de entorno exposed por Vite en la configuración de la consola.
 * No contiene secretos: solo valores públicos de compilación.
 */
export function resolveEnv(source: EnvSource): AppEnv {
  return {
    appName: readString(source.VITE_APP_NAME) ?? DEFAULT_APP_NAME,
    apiBaseUrl: readApiBaseUrl(source.VITE_API_BASE_URL),
  }
}

export const env = resolveEnv(import.meta.env as unknown as EnvSource)
