import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// Every route in src/routes.tsx, plus an unknown path for the 404 page. Add new
// routes here: they get the keyboard, overflow and axe checks.
const ROUTES = [
  '/',
  '/signup',
  '/login',
  '/privacy',
  '/terms',
  '/accessibility',
  '/style-guide',
  '/no-such-page',
]
const SCHEMES = ['light', 'dark'] as const
const WIDTHS = { phone: { width: 375, height: 812 }, desktop: { width: 1280, height: 800 } }

async function open(page: Page, route: string) {
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
}

// Like Safari by default, Playwright's WebKit tabs to form controls but not to
// links, with no setting to change it, so keyboard order is checked elsewhere.
const WEBKIT_SKIP = 'WebKit does not Tab to links'

/**
 * Presses Tab through the whole page. Returns, in focus order, each stop's
 * label and whether a focus ring was visible, plus the label of every
 * interactive element on the page.
 */
async function tabThrough(page: Page) {
  const expected = await page.evaluate(() => {
    const elements = document.querySelectorAll(
      'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])',
    )
    // Not what CSS hides at this width, such as the header's links on a phone.
    // A radio group is one Tab stop, its checked radio (arrow keys move inside).
    const shown = [...elements].filter(
      (element) =>
        element.checkVisibility() &&
        !(element instanceof HTMLInputElement && element.type === 'radio' && !element.checked),
    )
    return shown.map((element, index) => {
      element.setAttribute('data-tab-id', String(index))
      return `${index} ${element.tagName.toLowerCase()} ${element.textContent?.trim()}`
    })
  })

  const stops: { label: string; ring: boolean }[] = []
  for (let press = 0; press < expected.length; press++) {
    await page.keyboard.press('Tab')
    // The ring's colour fades in over `duration-quick`, so poll for it.
    const handle = await page.waitForFunction(() => {
      const element = document.activeElement
      if (!element || element === document.body) return { id: null, ring: false }
      // The phone-width theme toggle draws the ring on its pill, because the
      // select itself is transparent.
      const ring = [element, element.parentElement!].some((node) => {
        const style = getComputedStyle(node)
        const box = node.getBoundingClientRect()
        return (
          Number(style.opacity) > 0 &&
          style.outlineStyle !== 'none' &&
          parseFloat(style.outlineWidth) >= 2 &&
          // On screen, not parked outside it.
          box.bottom > 0 &&
          box.top < window.innerHeight
        )
      })
      return { id: element.getAttribute('data-tab-id'), ring }
    })
    const { id, ring } = await handle.jsonValue()
    stops.push({ label: id === null ? 'nothing' : expected[Number(id)], ring })
  }
  return { expected, stops }
}

for (const route of ROUTES) {
  for (const scheme of SCHEMES) {
    for (const [size, viewport] of Object.entries(WIDTHS)) {
      test(`${route}: Tab reaches everything with visible focus (${scheme}, ${size})`, async ({
        page,
        browserName,
      }) => {
        test.skip(browserName === 'webkit', WEBKIT_SKIP)

        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
        await page.setViewportSize(viewport)
        await open(page, route)

        const { expected, stops } = await tabThrough(page)

        // Every interactive element, once each, in document order.
        expect(stops.map((stop) => stop.label)).toEqual(expected)
        expect(stops.filter((stop) => !stop.ring).map((stop) => stop.label)).toEqual([])
      })
    }
  }

  test(`${route}: no horizontal overflow at 375px or desktop width`, async ({ page }) => {
    for (const viewport of Object.values(WIDTHS)) {
      await page.setViewportSize(viewport)
      await open(page, route)

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, `at ${viewport.width}px`).toBeLessThanOrEqual(0)
    }
  })

  for (const scheme of SCHEMES) {
    test(`${route}: no axe violations (WCAG 2.2 AA, ${scheme})`, async ({ page, browserName }) => {
      // The accessibility scan runs in Chromium only; layout checks run everywhere.
      test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')

      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      await open(page, route)

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(results.violations).toEqual([])
    })
  }
}

test('the skip link is first, shows on focus and moves focus to main', async ({
  page,
  browserName,
}) => {
  test.skip(browserName === 'webkit', WEBKIT_SKIP)

  await open(page, '/')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).not.toBeInViewport()

  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await expect(skip).toBeInViewport({ ratio: 1 })

  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})
