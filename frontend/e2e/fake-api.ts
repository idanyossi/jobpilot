import type { Page } from '@playwright/test'

// The browser checks run against the Vite dev server alone, with no Go API
// behind it (the full-stack test comes with #54). So every /api request is
// answered here, never by whatever happens to listen on the proxy's port.

type Options = {
  /** Who the API says is signed in; nobody by default. */
  signedInAs?: string
  /** What signup and login answer: refused (as a wrong password) by default. */
  auth?: 'refuse' | 'accept'
}

/** Answers the page's API calls as the Go API would. Call before `page.goto`. */
export async function fakeApi(page: Page, { signedInAs, auth = 'refuse' }: Options = {}) {
  const user = signedInAs ? { email: signedInAs } : null
  await page.route('**/api/**', (route) => {
    const { pathname } = new URL(route.request().url())
    const json = (status: number, body: unknown) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

    switch (`${route.request().method()} ${pathname}`) {
      case 'GET /api/auth/session':
        return json(200, { user })
      case 'POST /api/auth/signup':
      case 'POST /api/auth/login':
        if (auth === 'accept') {
          const { email } = route.request().postDataJSON() as { email: string }
          return json(200, { user: { email } })
        }
        return json(401, {
          code: 'invalid_credentials',
          error: 'That email and password don’t match an account. Check both and try again.',
        })
      case 'POST /api/auth/logout':
        return route.fulfill({ status: 204 })
      default:
        return json(404, { code: 'not_found', error: 'No such API route in the fake.' })
    }
  })
}
