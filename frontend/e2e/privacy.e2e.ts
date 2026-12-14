import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './fake-api.ts'
import { PUBLIC_ROUTES } from './routes.ts'

// The privacy policy's promises, checked in a real browser: no request leaves
// the site's origin and no cookie is set, on any public page, for a visitor
// without an account, even after using everything on it. (The API is faked;
// it alone would set the session cookie, on login.)

/** Does what a visitor can do on the page without leaving it. */
async function use(page: Page) {
  // Scroll the whole page, a screen at a time, for anything loaded on view.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight) {
      window.scrollTo(0, y)
      await new Promise(requestAnimationFrame)
    }
  })
  // Flip the theme and back, which writes to storage.
  const toggle = page.getByRole('button', { name: /^Switch to (light|dark) theme$/ })
  await toggle.click()
  // Hover every link, in case one prefetches its target. The skip link is
  // left out: it is parked off screen until focused, so it can't be hovered.
  for (const link of await page.locator('a:not([href="#main"])').all()) {
    if (await link.isVisible()) await link.hover()
  }
  for (const radio of await page.getByRole('radio').all()) await radio.check()
  for (const form of await page.getByRole('form').all()) {
    await form.getByRole('textbox', { name: 'Email' }).fill('tal@example.com')
    await form.getByLabel('Password').fill('long-enough-test')
    await form.getByRole('button').click()
  }
  await page.evaluate(() => document.fonts.ready)
  await page.waitForLoadState('networkidle')
}

for (const route of PUBLIC_ROUTES) {
  test(`${route}: nothing leaves the site’s origin and no cookie is set`, async ({
    page,
    context,
    baseURL,
  }) => {
    const site = new URL(baseURL!).host
    const elsewhere: string[] = []
    const cookieHeaders: string[] = []
    const check = (address: string) => {
      const url = new URL(address)
      // `data:` and `blob:` stay in the browser.
      if (/^(https?|wss?):$/.test(url.protocol) && url.host !== site) elsewhere.push(address)
    }
    // The context sees requests from every page and worker it opens.
    context.on('request', (request) => check(request.url()))
    page.on('websocket', (socket) => check(socket.url()))
    context.on('response', async (response) => {
      const cookie = await response.headerValue('set-cookie').catch(() => null)
      if (cookie) cookieHeaders.push(`${response.url()}: ${cookie}`)
    })

    await fakeApi(page)
    await page.goto(route)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await use(page)

    expect(elsewhere).toEqual([])
    expect(cookieHeaders).toEqual([])
    expect(await context.cookies()).toEqual([])
    expect(await page.evaluate(() => document.cookie)).toBe('')
    // The one thing kept on the device, as the privacy policy says.
    const stored = await page.evaluate(() => ({
      local: Object.keys(localStorage),
      session: Object.keys(sessionStorage),
    }))
    expect(stored.session).toEqual([])
    expect(stored.local.filter((key) => key !== 'theme')).toEqual([])
  })
}
