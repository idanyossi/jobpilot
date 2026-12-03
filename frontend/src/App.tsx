import { useLayoutEffect } from 'react'
import { BrowserRouter } from 'react-router'
import ThemeToggle from './components/ThemeToggle'
import { AppRoutes } from './routes'
import { restoreTheme } from './theme/theme'

export default function App() {
  useLayoutEffect(restoreTheme, [])

  return (
    <BrowserRouter>
      {/* Temporary home for the theme toggle: ticket #27 builds the real header. */}
      <header className="flex justify-end px-4 py-3 md:px-8">
        <ThemeToggle />
      </header>
      <AppRoutes />
    </BrowserRouter>
  )
}
