import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fakeApi } from './fake-api.ts'
import { APP_ROUTES, DEV_ROUTES, PUBLIC_ROUTES } from './routes.ts'

// The whole-site checks (ticket #32): every route in ./routes.ts, in both
// themes, on a phone and a desktop.
const ROUTES = [...PUBLIC_ROUTES, ...APP_ROUTES, ...DEV_ROUTES]
const SCHEMES = ['light', 'dark'] as const
const WIDTHS = { phone: { width: 375, height: 812 }, desktop: { width: 1280, height: 800 } }

/** How far the page can be scrolled sideways. */
const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

const faked = new WeakSet<Page>()

/** Opens the route, as a signed-in user for the app's pages. */
async function open(page: Page, route: string) {
  if (!faked.has(page)) {
    faked.add(page)
    const inApp = APP_ROUTES.includes(route)
    await fakeApi(page, inApp ? { signedInAs: 'tal@example.com' } : {})
  }
  await page.goto(route)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  // The app's pages show their heading while their data loads: check the
  // page once it has loaded, not while links are still arriving.
  await expect(page.getByRole('status').filter({ hasText: /^Loading/ })).toHaveCount(0)
}

// Like Safari by default, Playwright's WebKit tabs to form controls but not to
// links, with no setting to change it, so keyboard order is checked elsewhere.
const WEBKIT_SKIP = 'WebKit does not Tab to links'

/** Whether the focused element shows its focus ring, on screen. Runs in the page. */
function hasVisibleRing() {
  const element = document.activeElement
  if (!element || element === document.body) return false
  const style = getComputedStyle(element)
  const box = element.getBoundingClientRect()
  return (
    style.outlineStyle !== 'none' &&
    parseFloat(style.outlineWidth) >= 2 &&
    // On screen, not parked outside it.
    box.bottom > 0 &&
    box.top < window.innerHeight
  )
}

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

  const stops: { label: string; ring: boolean; state: string }[] = []
  for (let press = 0; press < expected.length; press++) {
    await page.keyboard.press('Tab')
    // Wait for it: on a long page, Firefox can scroll to the newly focused
    // element a frame or more after the key press.
    const ring = await page.waitForFunction(hasVisibleRing, undefined, { timeout: 2000 }).then(
      () => true,
      () => false,
    )
    const { id, state } = await page.evaluate(() => {
      const element = document.activeElement!
      const { outlineStyle, outlineWidth } = getComputedStyle(element)
      const top = Math.round(element.getBoundingClientRect().top)
      return {
        id: element.getAttribute('data-tab-id'),
        state: `outline ${outlineStyle} ${outlineWidth}, top ${top} of ${window.innerHeight}`,
      }
    })
    stops.push({ label: id === null ? 'nothing' : expected[Number(id)], ring, state })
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
        expect(stops.filter((stop) => !stop.ring)).toEqual([])
      })
    }
  }

  for (const scheme of SCHEMES) {
    test(`${route}: no horizontal overflow at 375px or desktop width (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
      for (const viewport of Object.values(WIDTHS)) {
        await page.setViewportSize(viewport)
        await open(page, route)
        expect(await overflow(page), `at ${viewport.width}px`).toBeLessThanOrEqual(0)
      }
    })

    for (const [size, viewport] of Object.entries(WIDTHS)) {
      test(`${route}: no axe violations (WCAG 2.2 AA, ${scheme}, ${size})`, async ({
        page,
        browserName,
      }) => {
        // The accessibility scan runs in Chromium only; layout checks run everywhere.
        test.skip(browserName !== 'chromium', 'axe scan runs in Chromium only')

        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })
        await page.setViewportSize(viewport)
        await open(page, route)

        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze()
        expect(results.violations).toEqual([])
      })
    }
  }

  // WCAG 1.4.10 asks for reflow at 320 px, 1.4.4 for text at 200%, and 1.4.12
  // for the reader's own text spacing.
  test(`${route}: reflows at 320px, with 200% text and wider text spacing`, async ({ page }) => {
    for (const [name, viewport, css] of [
      ['320px', { width: 320, height: 640 }, ''],
      ['200% text', WIDTHS.desktop, 'html { font-size: 200% }'],
      [
        'text spacing at 320px',
        { width: 320, height: 640 },
        `* { line-height: 1.5 !important; letter-spacing: 0.12em !important;
             word-spacing: 0.16em !important } p { margin-block-end: 2em !important }`,
      ],
    ] as const) {
      await page.setViewportSize(viewport)
      await open(page, route)
      if (css) await page.addStyleTag({ content: css })
      expect(await overflow(page), name).toBeLessThanOrEqual(0)
    }
  })
}

test('“Back to top” takes keyboard focus up with the page', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', WEBKIT_SKIP)

  await open(page, '/privacy')
  await page.getByRole('link', { name: 'Back to top' }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)

  await page.keyboard.press('Tab')
  await expect(page.getByRole('banner').getByRole('link', { name: 'JobPilot' })).toBeFocused()
})

test('short links still have a 44px tap target', async ({ page }) => {
  await page.setViewportSize(WIDTHS.phone)
  await open(page, '/')

  for (const link of [
    page.getByRole('banner').getByRole('link', { name: 'Log in' }),
    page.getByRole('contentinfo').getByRole('link', { name: 'Terms' }),
  ]) {
    await link.scrollIntoViewIfNeeded()
    // 21 px from its centre in each direction still lands on the link.
    const hits = await link.evaluate((a) => {
      const box = a.getBoundingClientRect()
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      return [
        [-21, 0],
        [21, 0],
        [0, -21],
        [0, 21],
      ].map(([dx, dy]) => a.contains(document.elementFromPoint(x + dx, y + dy)))
    })
    expect(hits).toEqual([true, true, true, true])
  }
})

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
