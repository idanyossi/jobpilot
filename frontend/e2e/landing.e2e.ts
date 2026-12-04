import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// What jsdom can't judge on the landing page. Keyboard, overflow and axe
// checks for `/` are in layout.e2e.ts.

test('no request leaves the site’s origin', async ({ page }) => {
  const origins = new Set<string>()
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol.startsWith('http')) origins.add(url.origin)
  })

  await page.goto('/', { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)

  expect([...origins]).toEqual([new URL(page.url()).origin])
})

test('the demo starts within the first desktop screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')

  await expect(page.getByRole('heading', { name: 'Try it on a sample resume' })).toBeInViewport()
})

for (const [width, drawing] of [
  [375, 'tall'],
  [1280, 'wide'],
] as const) {
  test(`at ${width}px only the ${drawing} architecture diagram shows`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/')

    const diagram = page.getByRole('img', { name: /^Architecture diagram/ })
    await expect(diagram).toHaveCount(1)
    const box = (await diagram.boundingBox())!
    expect(box.width > box.height).toBe(drawing === 'wide')
  })
}

test('a section link scrolls to its section, from this page and from another', async ({ page }) => {
  const section = page.getByRole('region', { name: 'What JobPilot does for you' })
  const footer = page.getByRole('contentinfo')

  for (const from of ['/', '/privacy']) {
    await page.goto(from)
    await footer.getByRole('link', { name: 'How it works' }).click()
    await expect(section).toBeInViewport()
    await expect(section).toBeFocused()
  }
})

test('opening a section’s address goes to that section', async ({ page }) => {
  await page.goto('/#how-its-built')

  await expect(page.getByRole('heading', { name: 'How it’s built' })).toBeInViewport()
})

// The Match demo (ticket #30). Its Tab order, overflow and a first axe pass
// are in layout.e2e.ts with the rest of `/`.
test.describe('the Match demo', () => {
  const demo = (page: Page) => page.getByRole('region', { name: 'Try it on a sample resume' })
  const POSTINGS = [
    ['Kettleby Freight', 'Strong match'],
    ['Fernhollow Health', 'Partial match'],
    ['Pebblewick Games', 'Weak match'],
  ] as const

  test('the keyboard picks a posting and the result follows', async ({ page, browserName }) => {
    // Keys on radios differ by browser; Chromium stands for all of them here.
    test.skip(browserName !== 'chromium', 'arrow keys checked in Chromium')
    await page.goto('/#demo')

    await demo(page)
      .getByRole('radio', { name: /Kettleby Freight/ })
      .focus()
    await page.keyboard.press('ArrowRight')

    await expect(demo(page).getByRole('radio', { name: /Fernhollow Health/ })).toBeChecked()
    await expect(demo(page).getByText('Match score 58 out of 100', { exact: true })).toBeVisible()
    await expect(demo(page).getByRole('status')).toContainText('Fernhollow Health')
  })

  for (const scheme of ['light', 'dark'] as const) {
    test(`every posting passes axe (${scheme})`, async ({ page, browserName }) => {
      test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await page.goto('/#demo')

      for (const [company, word] of POSTINGS) {
        await demo(page)
          .getByRole('radio', { name: new RegExp(company) })
          .check()
        await expect(demo(page).getByText(word, { exact: true })).toBeVisible()

        const results = await new AxeBuilder({ page })
          .include('#demo')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        expect(results.violations, company).toEqual([])
      }
    })
  }

  test('a cited line is marked by more than colour', async ({ page }) => {
    await page.goto('/#demo')

    const cited = demo(page).locator('mark').first()
    await expect(cited).toContainText('Cited by match reason 1')
    // The Pen rule on its start edge, and the reason's number beside it.
    expect(await cited.evaluate((mark) => getComputedStyle(mark).borderInlineStartWidth)).toBe(
      '3px',
    )
    await expect(cited.locator('sup')).toHaveText('1')
  })

  test('with reduced motion, the marks appear already drawn', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/#demo')
    await demo(page)
      .getByRole('radio', { name: /Fernhollow Health/ })
      .check()

    // Every animated mark: the highlighted lines, the pen ring, the result.
    const timings = await demo(page).evaluate((section) =>
      [...section.querySelectorAll('mark, path, .result-swap')]
        .map((element) => getComputedStyle(element))
        .filter((style) => style.animationName !== 'none')
        .map((style) => [style.animationDuration, style.animationDelay]),
    )
    expect(timings.length).toBeGreaterThanOrEqual(4)
    expect(new Set(timings.flat())).toEqual(new Set(['0s']))
  })
})
