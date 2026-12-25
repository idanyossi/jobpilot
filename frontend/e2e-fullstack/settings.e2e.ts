import { expect, test } from '@playwright/test'
import { accountEmail, PASSWORD } from './accounts.ts'
import { signUp } from './session.ts'

// Against the real API and database (see run.mjs). Account 4 is this file's.
const ACCOUNT = 4

test('change the password, then delete the account and find it gone', async ({ page }) => {
  await signUp(page, ACCOUNT)
  // Something of the account's own, which deleting must take with it.
  await page.goto('/app/experience/new')
  const add = page.getByRole('form', { name: 'Add an experience document' })
  await add.getByLabel('Title').fill('Resume, to be deleted')
  await add
    .getByLabel('Text', { exact: true })
    .fill('- Cut checkout latency from 900 ms to 180 ms.')
  await add.getByRole('button', { name: 'Add document' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Resume, to be deleted' })).toBeVisible()

  // A wrong current password is said at its field, and nothing changes.
  await page.getByRole('link', { name: 'Settings' }).click()
  const change = page.getByRole('form', { name: 'Change password' })
  await change.getByLabel('Current password').fill('not my password')
  await change.getByLabel('New password').fill('a brand new password')
  await change.getByRole('button', { name: 'Change password' }).click()
  await expect(change.getByLabel('Current password')).toHaveAccessibleDescription(
    /That isn’t your current password/,
  )

  // The right one changes it, and this session carries on.
  await change.getByLabel('Current password').fill(PASSWORD)
  await change.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText(/^Password changed\./)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()

  // Delete: the typed confirmation and the (new) password.
  await page.getByRole('button', { name: 'Delete account' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' })
  await dialog.getByLabel(/Type “delete my account”/).fill('delete my account')
  await dialog.getByLabel('Your password').fill('a brand new password')
  await dialog.getByRole('button', { name: 'Delete my account' }).click()

  await expect(page).toHaveURL(/\/$/)
  await expect(
    page.getByRole('status').filter({ hasText: 'Your account is deleted.' }),
  ).toBeVisible()
  // Logged out for real: the app turns a visitor away.
  await page.goto('/app/settings')
  await expect(page).toHaveURL(/\/login/)

  // And the account can no longer log in, with either password.
  for (const password of ['a brand new password', PASSWORD]) {
    await page.goto('/login')
    const form = page.getByRole('form', { name: 'Log in' })
    await form.getByLabel('Email').fill(accountEmail(ACCOUNT))
    await form.getByLabel('Password').fill(password)
    await form.getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByText(/don’t match an account/)).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  }
})
