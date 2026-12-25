import { expect, test } from '@playwright/test'
import { signUp, logOut } from './session.ts'

// Against the real API and database (see run.mjs): nothing here is faked.
test('sign up, see the Experience page, log out', async ({ page }) => {
  await signUp(page, 1)
  await expect(page.getByRole('heading', { level: 2, name: 'No experience yet' })).toBeVisible()

  await logOut(page)
  await expect(page.getByRole('link', { name: 'Log in' }).first()).toBeVisible()

  // Logged out for real: the app turns a visitor away.
  await page.goto('/app/experience')
  await expect(page).toHaveURL(/\/login/)
})
