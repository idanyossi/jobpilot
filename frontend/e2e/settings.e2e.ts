import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './fake-api.ts'

// What the layout checks can't see on /app/settings: the page with its errors
// shown, and with the delete confirmation open. The API is faked (fake-api.ts);
// the full-stack suite deletes an account for real.
async function open(page: Page) {
  await fakeApi(page, { signedInAs: 'tal@example.com' })
  await page.goto('/app/settings')
  await expect(page.getByRole('form', { name: 'Change password' })).toBeVisible()
}

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return violations
}

for (const scheme of ['light', 'dark'] as const) {
  test(`no axe violations, and no overflow at 375px, with errors and the dialog shown (${scheme})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page)

    const form = page.getByRole('form', { name: 'Change password' })
    await form.getByLabel('Current password').fill('wrong')
    await form.getByLabel('New password').fill('a better password')
    await form.getByRole('button', { name: 'Change password' }).click()
    await expect(form.getByLabel('Current password')).toHaveAttribute('aria-invalid', 'true')
    expect(await axe(page)).toEqual([])
    expect(await overflow(page)).toBe(0)

    await page.getByRole('button', { name: 'Delete account' }).click()
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
    await dialog.getByRole('button', { name: 'Delete my account' }).click()
    await expect(dialog.getByLabel(/Type “delete my account”/)).toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(await axe(page)).toEqual([])
    expect(await overflow(page)).toBe(0)
  })
}

test('the delete dialog works from the keyboard and Escape gives focus back', async ({ page }) => {
  await open(page)
  const trigger = page.getByRole('button', { name: 'Delete account' })
  await trigger.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await expect(dialog.getByRole('button', { name: 'Keep my account' })).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('deleting an account lands on the home page with the confirmation', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Delete account' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await dialog.getByLabel(/Type “delete my account”/).fill('delete my account')
  await dialog.getByLabel('Your password').fill('right')
  await dialog.getByRole('button', { name: 'Delete my account' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('status').filter({ hasText: 'Your account is deleted.' }),
  ).toBeVisible()
})
