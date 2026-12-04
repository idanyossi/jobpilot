import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// What jsdom can't judge: which colours the page really paints.
const PAPER = { light: 'rgb(246, 247, 249)', dark: 'rgb(19, 24, 35)' }

const body = (page: Page) => page.locator('body')
const toggle = (page: Page) => page.getByRole('button', { name: /^Switch to (light|dark) theme$/ })

for (const scheme of ['light', 'dark'] as const) {
  test(`follows a ${scheme} system theme by default`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme })
    await page.goto('/')

    const other = scheme === 'light' ? 'dark' : 'light'
    await expect(toggle(page)).toHaveAccessibleName(`Switch to ${other} theme`)
    await expect(body(page)).toHaveCSS('background-color', PAPER[scheme])
  })
}

test('a manual choice beats the system theme and survives a reload', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')

  await toggle(page).click()
  await expect(body(page)).toHaveCSS('background-color', PAPER.dark)

  await page.reload()
  await expect(toggle(page)).toHaveAccessibleName('Switch to light theme')
  await expect(body(page)).toHaveCSS('background-color', PAPER.dark)

  await toggle(page).click()
  await expect(body(page)).toHaveCSS('background-color', PAPER.light)
})

test('a stored choice is applied before the app runs', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('theme', 'dark'))
  // The app never loads, so only the inline script in index.html can act.
  await page.route('**/src/main.tsx', (route) => route.abort())
  await page.goto('/')

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('the toggle works from the keyboard', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')

  await toggle(page).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  await page.keyboard.press('Space')
  await expect(page.locator('html')).not.toHaveAttribute('data-theme')
})

test('the small toggle still has a 44px tap target', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/')

  // 21 px from its centre in each direction still lands on the button.
  const hits = await toggle(page).evaluate((button) => {
    const box = button.getBoundingClientRect()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    return [
      [-21, 0],
      [21, 0],
      [0, -21],
      [0, 21],
    ].map(([dx, dy]) => button.contains(document.elementFromPoint(x + dx, y + dy)))
  })
  expect(hits).toEqual([true, true, true, true])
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
