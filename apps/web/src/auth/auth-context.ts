import { createContext, useContext } from 'react'

type User = { id: string; email: string }

export class AuthRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export type AuthContextValue = {
  user: User | null
  token: string | null
  loading: boolean
  error: string | null
  login: (email: string, password: string) => Promise<boolean>
  logout: () => Promise<void>
  request: <T>(path: string, init?: RequestInit) => Promise<T>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return context
}
