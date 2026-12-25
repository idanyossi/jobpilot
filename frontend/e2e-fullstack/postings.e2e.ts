import { expect, test } from '@playwright/test'
import { accountEmail, PASSWORD } from './accounts.ts'
import { logOut, signUp } from './session.ts'

// The accounts the full-stack tests use are numbered (accounts.ts); this one
// uses 5. All text is made up.
const AD = `Kettleby Freight is hiring.

You will:
- Build billing services in Go.

<b>Not bold</b> & <script>window.hacked = true</script>`

test('save a job posting, read it with its line breaks, correct it, and delete it', async ({
  page,
}) => {
  await signUp(page, 5)
  await page
    .getByRole('navigation', { name: 'App' })
    .getByRole('link', { name: 'Job postings' })
    .click()
  await expect(page.getByRole('heading', { level: 2, name: 'No job postings yet' })).toBeVisible()

  await page.getByRole('link', { name: 'Add your first job posting' }).click()
  const form = page.getByRole('form', { name: 'Add a job posting' })
  await form.getByLabel('Company').fill('Kettleby Freight')
  await form.getByLabel('Title').fill('Senior Backend Engineer')
  await form.getByLabel('Link (optional)').fill('javascript:alert(1)')
  await form.getByLabel('Text of the job posting').fill(AD)
  await form.getByRole('button', { name: 'Save job posting' }).click()
  await expect(form.getByLabel('Link (optional)')).toBeFocused()
  await expect(form.getByText(/Use a link that starts with http/)).toBeVisible()

  await form.getByLabel('Link (optional)').fill('https://kettleby.example/jobs/42')
  await form.getByRole('button', { name: 'Save job posting' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Senior Backend Engineer' }),
  ).toBeVisible()
  await expect(page.getByText('Saved. It’s in your list now.')).toBeVisible()

  // The text is shown as text, with its line breaks; nothing in it ran.
  const text = page.getByRole('region', { name: 'Text of the job posting' })
  await expect(text).toContainText('<b>Not bold</b> & <script>window.hacked = true</script>')
  expect(await text.locator('b, script').count()).toBe(0)
  expect(await page.evaluate(() => 'hacked' in window)).toBe(false)
  expect(
    await text
      .getByText(/^Kettleby Freight is hiring\./)
      .evaluate((el) => (el as HTMLElement).innerText),
  ).toBe(AD)
  const link = page.getByRole('link', { name: /Open the job posting at kettleby\.example/ })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer')

  await page.getByRole('link', { name: 'Correct this job posting' }).click()
  await page.getByLabel('Title').fill('Staff Backend Engineer')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Staff Backend Engineer' }),
  ).toBeVisible()

  // Someone else can't open it.
  const id = new URL(page.url()).pathname.split('/').pop()
  await logOut(page)
  await signUp(page, 6)
  const theirs = await page.request.get(`/api/postings/${id}`)
  expect(theirs.status()).toBe(404)
  await logOut(page)

  // Back as the owner: delete it, after a way out.
  await page.goto('/login')
  const login = page.getByRole('form', { name: 'Log in' })
  await login.getByLabel('Email').fill(accountEmail(5))
  await login.getByLabel('Password').fill(PASSWORD)
  await login.getByRole('button', { name: 'Log in' }).click()
  await expect(page).toHaveURL(/\/app\/experience$/)
  await page.goto(`/app/postings/${id}`)
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Keep it' }).click()
  await page.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete job posting' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Job postings' })).toBeVisible()
  await expect(
    page.getByText('Deleted “Staff Backend Engineer at Kettleby Freight”.'),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: 'No job postings yet' })).toBeVisible()
})
