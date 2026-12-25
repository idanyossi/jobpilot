import { expect, test } from '@playwright/test'
import { signUp } from './session.ts'

// Uses account 7 (see accounts.ts). All text is made up. The API runs
// the fake model, so the match follows from the words of the two texts.

test('paste a resume, save a job posting, see a match with a cited line', async ({ page }) => {
  await signUp(page, 7)
  await page.goto('/app/postings/new')
  const form = page.getByRole('form', { name: 'Add a job posting' })
  await form.getByLabel('Company').fill('Kettleby Freight')
  await form.getByLabel('Title').fill('Senior Backend Engineer')
  await form
    .getByLabel('Text of the job posting')
    .fill('You need:\n- PostgreSQL\n- Falconry\n\nNice to have:\n- Kafka')
  await form.getByRole('button', { name: 'Save job posting' }).click()

  // No experience yet: an explanation, not a score.
  const match = page.getByRole('region', { name: 'Match' })
  await expect(match.getByText(/haven’t added any experience/)).toBeVisible()
  const posting = page.url()

  await match.getByRole('link', { name: 'Add experience' }).click()
  await page.getByLabel('Title').fill('My resume')
  await page
    .getByRole('textbox', { name: /text/i })
    .fill('## Skills\n\n- Go, PostgreSQL, Kafka\n- Led a team')
  await page.getByRole('main').getByRole('button', { name: /add/i }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'My resume' })).toBeVisible()

  // The match started by itself.
  await page.goto(posting)
  await expect(match.getByText('Match score: 57 out of 100.')).toBeVisible({ timeout: 15_000 })
  await expect(match.getByText('This is a trial result, not a real judgement.')).toBeVisible()
  await expect(match.getByText('Go, PostgreSQL, Kafka').first()).toBeVisible()
  await expect(match.getByText('Falconry')).toBeVisible()
  await expect(match.getByRole('link', { name: 'My resume' }).first()).toBeVisible()
})
