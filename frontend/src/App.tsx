import { useLayoutEffect } from 'react'
import { BrowserRouter } from 'react-router'
import { AppRoutes } from './routes'
import { restoreTheme } from './theme/theme'

export default function App() {
  useLayoutEffect(restoreTheme, [])

  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  )
}
