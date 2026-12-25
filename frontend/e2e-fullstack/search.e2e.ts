import { expect, test } from '@playwright/test'
import { logOut, signUp } from './session.ts'

// The fake embedder gives the same text the same vector and any other text an
// unrelated one. A line is embedded with its heading, so the line searched for
// has none: it stands before the first heading.
const LINE = 'Led a team of 4 engineers through the move to six Go services.'
const RESUME = `- ${LINE}

## Skills

- Go, PostgreSQL, Kafka
`

test('paste a resume, wait until it is ready, search, and find the line', async ({ page }) => {
  await signUp(page, 2)
  for (const title of ['Resume, backend roles', 'Resume, team lead roles']) {
    await page.goto('/app/experience/new')
    const form = page.getByRole('form', { name: 'Add an experience document' })
    await form.getByLabel('Title').fill(title)
    await form.getByLabel('Text', { exact: true }).fill(RESUME)
    await form.getByRole('button', { name: 'Add document' }).click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.getByText('2 lines, all processed.')).toBeVisible({ timeout: 20_000 })
  }

  await page.getByRole('link', { name: 'All experience' }).click()
  await page.getByRole('searchbox', { name: 'What to look for' }).fill(LINE)
  await page.getByRole('button', { name: 'Search' }).click()

  await expect(page.getByText(/^2 lines for “Led a team of 4/)).toBeVisible()
  const first = page.getByRole('region', { name: 'Nearest lines' }).getByRole('listitem').first()
  await expect(first).toContainText(LINE)
  await expect(first).toContainText('Similarity 1.00')
  await expect(first).toContainText('In Resume, team lead roles, also in Resume, backend roles')

  // Someone else finds only their own.
  await logOut(page)
  await signUp(page, 3)
  const theirs = await page.request.post('/api/experience/search', { data: { query: LINE } })
  expect(await theirs.json()).toEqual({ results: [] })
})
