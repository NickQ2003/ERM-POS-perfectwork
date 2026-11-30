import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'

import { createAppRouter } from './app/router'
import { AuthProvider } from './auth/auth'
import './styles/global.css'

const container = document.getElementById('root')

if (!container) {
  throw new Error('No se encontró el contenedor #root en index.html')
}

createRoot(container).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={createAppRouter()} />
    </AuthProvider>
  </StrictMode>,
)
