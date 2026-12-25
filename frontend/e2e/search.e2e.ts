import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './fake-api.ts'

// What the layout checks can't see: "Search your experience" after a search.
// The API is faked (fake-api.ts); the full-stack suite searches for real.
async function open(page: Page) {
  await fakeApi(page, { signedInAs: 'tal@example.com' })
  await page.goto('/app/experience')
  await expect(page.getByRole('search')).toBeVisible()
}

const results = (page: Page) => page.getByRole('region', { name: 'Nearest lines' })
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  return violations
}

for (const scheme of ['light', 'dark'] as const) {
  test(`no axe violations with an error, results or a failure shown (${scheme})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
    await open(page)
    const field = page.getByRole('searchbox', { name: 'What to look for' })

    await field.press('Enter')
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(await axe(page)).toEqual([])

    await field.fill('led a team')
    await field.press('Enter')
    await expect(results(page)).toBeVisible()
    await results(page).getByText('Also in 5 other documents').click()
    expect(await axe(page)).toEqual([])

    await field.fill('fail')
    await field.press('Enter')
    await expect(page.getByText('The local model isn’t running.')).toBeVisible()
    expect(await axe(page)).toEqual([])
  })
}

test('keyboard only: search, hear the count, unfold the documents, open one', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'WebKit does not Tab to links')
  await open(page)
  await page.getByRole('searchbox', { name: 'What to look for' }).focus()
  await page.keyboard.type('led a team')
  await page.keyboard.press('Enter')

  await expect(
    page.getByRole('status').filter({ hasText: '2 lines for “led a team”, nearest first.' }),
  ).toBeVisible()
  // The Search button, the first line's document, then what it folds away.
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Search' })).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const fold = results(page).locator('summary')
  await expect(fold).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(
    results(page).getByRole('link', { name: 'Resume for application 1' }).first(),
  ).toBeFocused()
})

test('results reflow at 375px and 320px, and with 200% text', async ({ page }) => {
  await open(page)
  await page.getByRole('searchbox', { name: 'What to look for' }).fill('a'.repeat(200))
  await page.getByRole('button', { name: 'Search' }).click()
  await results(page).locator('summary').click()

  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 700 })
    expect(await overflow(page), `at ${width}px`).toBeLessThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addStyleTag({ content: 'html { font-size: 200% }' })
  expect(await overflow(page), 'with 200% text').toBeLessThanOrEqual(0)
})
