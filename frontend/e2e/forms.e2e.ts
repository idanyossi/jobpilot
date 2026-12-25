import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './fake-api.ts'

// What the layout checks can't see: the forms after a submit. (layout.e2e.ts
// already runs Tab, overflow and axe over both pages as they load.) The API is
// faked (fake-api.ts): a wrong password, or a successful login.
const FORMS = [
  { url: '/signup', name: 'Sign up', endpoint: '/api/auth/signup' },
  { url: '/login', name: 'Log in', endpoint: '/api/auth/login' },
]
const LIMITED = 'Too many attempts. Try again in a few minutes.'
const REFUSED = 'That email and password don’t match an account. Check both and try again.'

async function open(page: Page, url: string) {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // Let the fonts finish, so they aren't counted as requests made by a submit.
  await page.waitForLoadState('networkidle')
}

async function axe(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return results.violations
}

for (const { url, name, endpoint } of FORMS) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${url}: no axe violations with field errors or a refusal shown (${scheme})`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await fakeApi(page)
      await open(page, url)

      const form = page.getByRole('form', { name })
      await form.getByRole('button', { name }).click()
      await expect(form.getByRole('textbox', { name: 'Email' })).toHaveAttribute(
        'aria-invalid',
        'true',
      )
      expect(await axe(page)).toEqual([])

      await form.getByRole('textbox', { name: 'Email' }).fill('tal@example.com')
      await form.getByLabel('Password').fill('long-enough-test')
      await form.getByRole('button', { name }).click()
      await expect(page.getByRole('status')).toHaveText(REFUSED)
      expect(await axe(page)).toEqual([])
    })
  }

  for (const scheme of ['light', 'dark'] as const) {
    test(`${url}: the limit message is announced, and the page passes axe and reflows at 375px (${scheme})`, async ({
      page,
      browserName,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.setViewportSize({ width: 375, height: 812 })
      await fakeApi(page, { auth: 'limit' })
      await open(page, url)

      const form = page.getByRole('form', { name })
      await form.getByRole('textbox', { name: 'Email' }).fill('tal@example.com')
      await form.getByLabel('Password').fill('long-enough-test')
      await form.getByRole('button', { name }).click()
      // The status region is on the page before the message arrives, so a
      // screen reader announces it.
      const status = page.getByRole('status')
      await expect(status).toHaveText(LIMITED)
      await expect(status).toBeVisible()
      // Not a field's fault, so no field is marked.
      await expect(form.getByLabel('Password')).not.toHaveAttribute('aria-invalid')

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      if (browserName === 'chromium') expect(await axe(page)).toEqual([])
    })
  }

  test(`${url}: keyboard-only, errors then a valid submit that lands in the app`, async ({
    page,
  }) => {
    await fakeApi(page, { auth: 'accept' })
    await open(page, `${url}?next=%2Fapp%2Fsettings`)
    const form = page.getByRole('form', { name })
    const email = form.getByRole('textbox', { name: 'Email' })
    const password = form.getByLabel('Password')

    const sent: string[] = []
    page.on('request', (request) =>
      sent.push(`${request.method()} ${new URL(request.url()).pathname}`),
    )

    await email.focus()
    await page.keyboard.press('Enter')
    await expect(email).toBeFocused()
    await expect(email).toHaveAccessibleDescription('Enter your email address.')
    expect(sent).toEqual([])

    await page.keyboard.type('tal@example.com')
    await page.keyboard.press('Tab')
    await expect(password).toBeFocused()
    await page.keyboard.type('long-enough-test')
    await page.keyboard.press('Enter')

    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
    expect(new URL(page.url()).pathname).toBe('/app/settings')
    expect(sent).toContain(`POST ${endpoint}`)
    // The password went in a POST body, never the address.
    expect(page.url()).not.toContain('long-enough-test')
  })
}

test('the app header: log out with the keyboard, and land on the home page', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit does not Tab to links')
  await fakeApi(page, { signedInAs: 'tal@example.com' })
  await page.goto('/app/experience')
  await expect(page.getByRole('heading', { level: 1, name: 'Experience' })).toBeVisible()

  await page.getByRole('banner').getByRole('button', { name: 'Log out' }).focus()
  await page.keyboard.press('Enter')

  await expect(page.getByRole('heading', { level: 1, name: /^Know why a job fits/ })).toBeVisible()
  expect(new URL(page.url()).pathname).toBe('/')
})
