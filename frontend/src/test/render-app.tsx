import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import App from '../App'

/**
 * Renders the whole app as a user who opened `url` in the browser, and
 * returns Testing Library's render result plus a `user` for clicks and typing.
 *
 *   const { user } = renderApp('/jobs')
 *   await user.click(screen.getByRole('button', { name: 'Apply' }))
 *
 * The seam is the browser URL, not a router: the helper sets
 * `window.location` and renders `<App />`, the same component `main.tsx`
 * mounts. So `App` must own everything below the DOM mount point:
 * providers, `<BrowserRouter>` and the `<Routes>` tree. When routing arrives
 * (spec #1), it goes inside `App`, and this helper does not change.
 */
export function renderApp(url = '/') {
  window.history.replaceState(null, '', url)
  const user = userEvent.setup()
  const result = render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  return { user, ...result }
}
