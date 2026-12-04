import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// What the layout checks can't see: the forms after a submit. (layout.e2e.ts
// already runs Tab, overflow and axe over both pages as they load.)
const FORMS = [
  { url: '/signup', name: 'Sign up' },
  { url: '/login', name: 'Log in' },
]
const ACCEPTED = 'Accounts open soon. Nothing was sent or saved.'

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

for (const { url, name } of FORMS) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${url}: no axe violations with errors or the status shown (${scheme})`, async ({
      page,
      browserName,
    }) => {
      test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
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
      await expect(page.getByRole('status')).toHaveText(ACCEPTED)
      expect(await axe(page)).toEqual([])
    })
  }

  test(`${url}: keyboard-only, errors then a valid submit that sends nothing`, async ({ page }) => {
    await open(page, url)
    const form = page.getByRole('form', { name })
    const email = form.getByRole('textbox', { name: 'Email' })
    const password = form.getByLabel('Password')

    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))

    await email.focus()
    await page.keyboard.press('Enter')
    await expect(email).toBeFocused()
    await expect(email).toHaveAccessibleDescription('Enter your email address.')

    await page.keyboard.type('tal@example.com')
    await page.keyboard.press('Tab')
    await expect(password).toBeFocused()
    await page.keyboard.type('long-enough-test')
    await page.keyboard.press('Enter')

    await expect(page.getByRole('status')).toHaveText(ACCEPTED)
    expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(url)
    expect(requests).toEqual([])
  })
}
