import { screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { apiError, fakeApi, signedInAs } from '../test/fake-api'
import { renderApp } from '../test/render-app'

const EMAIL = 'tal@example.com'

const banner = () => within(screen.getByRole('banner'))

test.each(['/app', '/app/experience', '/app/settings?tab=x#y'])(
  'a signed-out visitor to %s is sent to login, which knows where to return',
  async (url) => {
    fakeApi()

    renderApp(url)

    expect(await screen.findByRole('heading', { level: 1, name: 'Log in' })).toBeVisible()
    expect(window.location.pathname).toBe('/login')
    const next = new URLSearchParams(window.location.search).get('next')
    expect(next).toBe(url === '/app' ? '/app/experience' : url)
  },
)

test('while the session is checked, the app says so', () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise(() => {})),
  )

  renderApp('/app/experience')

  expect(screen.getByRole('status')).toHaveTextContent('Checking that you’re logged in…')
})

test('/app opens the Experience page, with the app’s own header', async () => {
  fakeApi({ 'GET /api/auth/session': signedInAs(EMAIL) })

  renderApp('/app')

  expect(await screen.findByRole('heading', { level: 1, name: 'Experience' })).toBeVisible()
  expect(window.location.pathname).toBe('/app/experience')
  expect(document.title).toBe('Experience – JobPilot')
  expect(await screen.findByRole('heading', { level: 2, name: 'No experience yet' })).toBeVisible()

  expect(banner().getByRole('link', { name: 'JobPilot' })).toHaveAttribute(
    'href',
    '/app/experience',
  )
  const nav = within(banner().getByRole('navigation', { name: 'App' }))
  expect(nav.getByRole('link', { name: 'Experience' })).toHaveAttribute('aria-current', 'page')
  expect(nav.getByRole('link', { name: 'Settings' })).not.toHaveAttribute('aria-current')
  expect(banner().getByRole('button', { name: 'Log out' })).toBeVisible()
  expect(banner().queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
})

test('the header moves between the app’s pages', async () => {
  fakeApi({ 'GET /api/auth/session': signedInAs(EMAIL) })
  const { user } = renderApp('/app/experience')

  await screen.findByRole('heading', { level: 1, name: 'Experience' })
  await user.click(banner().getByRole('link', { name: 'Settings' }))

  expect(screen.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  expect(banner().getByRole('link', { name: 'Settings' })).toHaveAttribute('aria-current', 'page')
  expect(screen.getByRole('main')).toHaveFocus()
})

test('an unknown app address shows the not-found page inside the app', async () => {
  fakeApi({ 'GET /api/auth/session': signedInAs(EMAIL) })

  renderApp('/app/no-such-page')

  expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible()
  expect(banner().getByRole('button', { name: 'Log out' })).toBeVisible()
})

test('Log out ends the session on the server and leaves the app', async () => {
  const api = fakeApi({
    'GET /api/auth/session': signedInAs(EMAIL),
    'POST /api/auth/logout': { status: 204 },
  })
  const { user } = renderApp('/app/settings')

  await screen.findByRole('heading', { level: 1 })
  await user.click(banner().getByRole('button', { name: 'Log out' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: /^Know why a job fits/ }),
  ).toBeVisible()
  expect(window.location.pathname).toBe('/')
  expect(api.calls).toContainEqual({ method: 'POST', path: '/api/auth/logout', body: undefined })
  expect(banner().getByRole('link', { name: 'Log in' })).toBeVisible()
  expect(banner().queryByRole('link', { name: 'Open app' })).not.toBeInTheDocument()
})

test('if logging out fails, the reader is told and stays logged in', async () => {
  fakeApi({
    'GET /api/auth/session': signedInAs(EMAIL),
    'POST /api/auth/logout': apiError(500, 'internal', 'Something went wrong on our side.'),
  })
  const { user } = renderApp('/app/experience')

  await screen.findByRole('heading', { level: 1 })
  await user.click(banner().getByRole('button', { name: 'Log out' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t log out')
  expect(window.location.pathname).toBe('/app/experience')
})

test.each(['/', '/privacy'])('%s shows “Open app” in the header when signed in', async (url) => {
  fakeApi({ 'GET /api/auth/session': signedInAs(EMAIL) })
  const { user } = renderApp(url)

  const open = await banner().findByRole('link', { name: 'Open app' })
  expect(banner().queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()
  expect(banner().queryByRole('link', { name: 'Sign up' })).not.toBeInTheDocument()
  const footer = within(screen.getByRole('contentinfo'))
  expect(footer.getByRole('link', { name: 'Open app' })).toHaveAttribute('href', '/app')
  expect(footer.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument()

  await user.click(open)
  expect(await screen.findByRole('heading', { level: 1, name: 'Experience' })).toBeVisible()
})

test('signed out, or with the API unreachable, the header offers Log in and Sign up', async () => {
  // The default test fetch fails, as an unreachable API would.
  renderApp('/')

  expect(banner().getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login')
  expect(banner().getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup')
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/auth/session', expect.anything()))
  expect(banner().queryByRole('link', { name: 'Open app' })).not.toBeInTheDocument()
})
