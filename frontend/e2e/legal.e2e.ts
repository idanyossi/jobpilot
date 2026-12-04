import { expect, test } from '@playwright/test'

// The privacy, terms and accessibility pages (ticket #31). Their keyboard,
// 375 px reflow and axe checks run in layout.e2e.ts with every other route.

const PAGES = [
  { link: 'Privacy', heading: 'Privacy policy', path: '/privacy' },
  { link: 'Terms', heading: 'Terms of use', path: '/terms' },
  { link: 'Accessibility', heading: 'Accessibility statement', path: '/accessibility' },
]

for (const { link, heading, path } of PAGES) {
  test(`the footer reaches ${path}, which shows a draft notice`, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('contentinfo').getByRole('link', { name: link, exact: true }).click()

    await expect(page).toHaveURL(path)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible()
    await expect(page.getByRole('main').getByText(/^(Draft|טיוטה)$/)).toBeVisible()
  })
}

test('the footer has no Hebrew link: the English statement leads to the Hebrew one', async ({
  page,
}) => {
  await page.goto('/')
  await expect(
    page.getByRole('contentinfo').getByRole('link', { name: 'הצהרת נגישות' }),
  ).toHaveCount(0)
})

test('the Hebrew statement renders right to left', async ({ page }) => {
  await page.goto('/he/accessibility')
  const heading = page.getByRole('heading', { level: 1, name: 'הצהרת נגישות' })
  await expect(heading).toBeVisible()

  await expect(page.locator('html')).toHaveAttribute('lang', 'he')
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
  expect(await heading.evaluate((element) => getComputedStyle(element).direction)).toBe('rtl')

  // Text starts at the right: the heading hugs the content's right edge.
  const main = page.getByRole('main')
  const text = (await main.locator('.legal-text p').first().boundingBox())!
  const title = (await heading.boundingBox())!
  expect(Math.abs(title.x + title.width - (text.x + text.width))).toBeLessThanOrEqual(1)
  expect(title.x).toBeGreaterThan(text.x)
})

test('the two statements link to each other', async ({ page }) => {
  await page.goto('/accessibility')
  const hebrew = page.getByRole('main').getByRole('link', { name: 'הצהרת הנגישות בעברית' })
  await expect(hebrew).toHaveAttribute('lang', 'he')
  await hebrew.click()
  await expect(page).toHaveURL('/he/accessibility')

  await page
    .getByRole('main')
    .getByRole('link', { name: 'Accessibility statement in English' })
    .click()
  await expect(page).toHaveURL('/accessibility')
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
})
