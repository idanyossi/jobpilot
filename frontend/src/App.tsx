import { useLayoutEffect } from 'react'
import { BrowserRouter } from 'react-router'
import { AppRoutes } from './routes'
import SessionProvider from './session/SessionProvider'
import { restoreTheme } from './theme/theme'

export default function App() {
  useLayoutEffect(restoreTheme, [])

  return (
    <BrowserRouter>
      <SessionProvider>
        <AppRoutes />
      </SessionProvider>
    </BrowserRouter>
  )
}
