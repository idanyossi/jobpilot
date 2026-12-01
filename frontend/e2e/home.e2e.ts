import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('home page has no horizontal overflow at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'JobPilot', level: 1 })).toBeVisible()

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
})

test('home page has no axe violations (WCAG 2.2 AA)', async ({ page, browserName }) => {
  // The accessibility scan runs in Chromium only; layout checks run everywhere.
  test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')

  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'JobPilot', level: 1 })).toBeVisible()

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})
