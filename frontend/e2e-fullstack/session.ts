import { expect, type Page } from '@playwright/test'
import { accountEmail, PASSWORD } from './accounts.ts'

/** Signs up through the form, which lands on the Experience page. */
export async function signUp(page: Page, account: number) {
  await page.goto('/signup')
  const form = page.getByRole('form', { name: 'Sign up' })
  await form.getByLabel('Email').fill(accountEmail(account))
  await form.getByLabel('Password').fill(PASSWORD)
  await form.getByRole('button', { name: 'Sign up' }).click()
  await expect(page).toHaveURL(/\/app\/experience$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Experience' })).toBeVisible()
}

/** Logs out from the app's header, which returns to the home page. */
export async function logOut(page: Page) {
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/$/)
}
