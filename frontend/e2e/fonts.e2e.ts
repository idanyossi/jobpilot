import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('fonts load from the site itself and no request leaves its origin', async ({ page }) => {
  const origins = new Set<string>()
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http')) origins.add(url.origin)
  })

  // The style guide uses every face and weight.
  await page.goto('/style-guide')
  await expect(page.getByRole('heading', { name: 'Style guide', level: 1 })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)

  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
  )
  expect(loaded).toContain('Alegreya')
  expect(loaded).toContain('Alegreya Sans')
  expect([...origins]).toEqual([new URL(page.url()).origin])
})

test('the style guide shows both themes', async ({ page }) => {
  await page.goto('/style-guide')
  const background = (name: string) =>
    page.getByRole('region', { name }).evaluate((el) => getComputedStyle(el).backgroundColor)

  expect(await background('Light theme')).toBe('rgb(246, 247, 249)')
  expect(await background('Dark theme')).toBe('rgb(19, 24, 35)')
})

test('the style guide has no axe violations (WCAG 2.2 AA)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')

  await page.goto('/style-guide')
  await expect(page.getByRole('heading', { name: 'Style guide', level: 1 })).toBeVisible()

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})
