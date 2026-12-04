import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// What jsdom can't judge: which colours the page really paints.
const PAPER = { light: 'rgb(246, 247, 249)', dark: 'rgb(19, 24, 35)' }

const body = (page: Page) => page.locator('body')
const toggle = (page: Page) => page.getByRole('combobox', { name: 'Theme' })

for (const scheme of ['light', 'dark'] as const) {
  test(`follows a ${scheme} system theme by default`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/')

    await expect(toggle(page)).toHaveValue('system')
    await expect(body(page)).toHaveCSS('background-color', PAPER[scheme])
  })
}

test('a manual choice beats the system theme and survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')

  await toggle(page).selectOption('Dark')
  await expect(body(page)).toHaveCSS('background-color', PAPER.dark)

  await page.reload()
  await expect(toggle(page)).toHaveValue('dark')
  await expect(body(page)).toHaveCSS('background-color', PAPER.dark)

  await toggle(page).selectOption('System')
  await expect(body(page)).toHaveCSS('background-color', PAPER.light)
})

test('a stored choice is applied before the app runs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  // The app never loads, so only the inline script in index.html can act.
  await page.route('**/src/main.tsx', (route) => route.abort())
  await page.goto('/')

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the toggle works from the keyboard', async ({ page, browserName }) => {
  // Keys on a closed <select> differ by browser and OS; the control is native.
  test.skip(browserName !== 'chromium', 'select keyboard behaviour checked in Chromium only')

  await page.goto('/')
  // Skip link, wordmark, the two section links, then the toggle.
  for (let press = 0; press < 5; press++) await page.keyboard.press('Tab')
  await expect(toggle(page)).toBeFocused()
  await page.keyboard.press('d')

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('below 640px the toggle is an icon that is still a usable tap target', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')

  await expect(toggle(page)).toHaveCSS('opacity', '0')
  const box = await toggle(page).boundingBox()
  expect(box!.width).toBeGreaterThanOrEqual(44)
  expect(box!.height).toBeGreaterThanOrEqual(44)
})

test('reduced motion zeroes the motion durations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')

  const durations = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement)
    return ['quick', 'base', 'mark', 'stagger'].map((name) =>
      parseFloat(style.getPropertyValue(`--duration-${name}`)),
    )
  })
  expect(durations).toEqual([0, 0, 0, 0])
})

test('a manually chosen dark theme has no axe violations', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')

  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  await page.goto('/')
  await expect(body(page)).toHaveCSS('background-color', PAPER.dark)

  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(results.violations).toEqual([])
})
