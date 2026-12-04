import { expect, test, type Locator, type Page } from '@playwright/test'
import { DEV_ROUTES, PUBLIC_ROUTES } from './routes.ts'

// How links look and move: docs/design/README.md, "Links".

const ROUTES = [...PUBLIC_ROUTES, ...DEV_ROUTES]

/** What a standalone link shows right now: its grey underline and its stroke. */
function marks(link: Locator) {
  return link.evaluate((a) => ({
    underline:
      getComputedStyle(a.querySelector('.pen-link-text')!).textDecorationColor !==
      'rgba(0, 0, 0, 0)',
    stroke: getComputedStyle(a.querySelector('.pen-link-stroke')!).clipPath,
  }))
}
const AT_REST = { underline: true, stroke: 'inset(0px 100% 0px 0px)' }
const DRAWN = { underline: false, stroke: expect.stringMatching(/^inset\(0px( 0px)*\)$/) }

const footerLink = (page: Page) =>
  page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' })

/**
 * Records every frame of a link's two marks while `act` changes its state, and
 * returns how many frames showed both, and how many were part way through.
 */
async function watchFrames(link: Locator, act: () => Promise<unknown>) {
  await link.evaluate((a) => {
    const text = a.querySelector('.pen-link-text')!
    const stroke = a.querySelector('.pen-link-stroke')!
    const seen = { both: 0, drawing: 0 }
    Object.assign(window, { seen })
    const frame = () => {
      const color = getComputedStyle(text).textDecorationColor
      // "rgb(...)" is opaque; "rgba(r, g, b, a)" carries its alpha last.
      const alpha = color.startsWith('rgba') ? parseFloat(color.split(',')[3]) : 1
      // "inset(0px 40% 0px 0px)": how much of the stroke is still clipped off.
      const clip = getComputedStyle(stroke).clipPath
      const hidden = parseFloat(clip.slice('inset('.length).split(' ')[1] ?? '0')
      if (alpha > 0.05 && hidden < 99) seen.both++
      if (hidden > 1 && hidden < 99) seen.drawing++
      requestAnimationFrame(frame)
    }
    frame()
  })
  await act()
  await link.page().waitForTimeout(800)
  return link.page().evaluate(() => {
    const { seen } = window as unknown as { seen: { both: number; drawing: number } }
    const result = { ...seen }
    seen.both = seen.drawing = 0
    return result
  })
}

for (const scheme of ['light', 'dark'] as const) {
  test(`every link has an underline at rest (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' })

    for (const route of ROUTES) {
      await page.goto(route)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

      const bare = await page.evaluate(() =>
        [...document.querySelectorAll('a')]
          .filter((a) => {
            // The wordmark is a logo, and ButtonLinks are filled buttons.
            if (a.getAttribute('href') === '/' && a.textContent?.endsWith('JobPilot')) return false
            if (a.classList.contains('bg-pen')) return false
            // The current section shows the pen stroke instead.
            if (a.hasAttribute('aria-current')) return false
            const style = getComputedStyle(a.querySelector('.pen-link-text') ?? a)
            return !(
              style.textDecorationLine === 'underline' &&
              style.textDecorationColor !== 'rgba(0, 0, 0, 0)'
            )
          })
          .map((a) => a.textContent),
      )
      expect(bare, route).toEqual([])
    }
  })
}

test('hover swaps the underline for the stroke, never showing both', async ({ page }) => {
  await page.goto('/')
  const link = footerLink(page)
  await link.scrollIntoViewIfNeeded()
  expect(await marks(link)).toEqual(AT_REST)

  const entering = await watchFrames(link, () => link.hover())
  expect(entering.both).toBe(0)
  expect(entering.drawing).toBeGreaterThan(0)
  expect(await marks(link)).toEqual(DRAWN)

  const leaving = await watchFrames(link, () => page.mouse.move(0, 0))
  expect(leaving.both).toBe(0)
  expect(leaving.drawing).toBeGreaterThan(0)
  expect(await marks(link)).toEqual(AT_REST)
})

test('keyboard focus shows the stroke and the focus ring', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const link = footerLink(page)

  // A key press first, so the browser treats the focus as keyboard focus.
  await page.keyboard.press('Shift')
  await link.focus()

  await expect.poll(() => marks(link)).toEqual(DRAWN)
  await expect(link).toHaveCSS('outline-style', 'solid')
  await expect(link).toHaveCSS('outline-width', '2px')
})

test('with reduced motion, the swap is instant', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const link = footerLink(page)

  await link.hover()

  expect(await marks(link)).toEqual(DRAWN)
  await expect(link.locator('.pen-link-stroke')).toHaveCSS('transition-duration', '0s')
})

test('the stroke fits its link and mirrors on a right-to-left page', async ({ page }) => {
  await page.goto('/')
  const link = footerLink(page)
  const stroke = link.locator('.pen-link-stroke')
  const text = link.locator('.pen-link-text')

  for (const dir of ['ltr', 'rtl']) {
    await page.evaluate((value) => (document.documentElement.dir = value), dir)

    const strokeBox = (await stroke.boundingBox())!
    const textBox = (await text.boundingBox())!
    expect(strokeBox.x, dir).toBeCloseTo(textBox.x, 0)
    expect(strokeBox.width, dir).toBeCloseTo(textBox.width, 0)
    // Mirrored, so the clip opens from the right: the inline start.
    await expect(stroke).toHaveCSS('scale', dir === 'rtl' ? '-1 1' : 'none')
  }
})

test('the header marks the landing section in view as the reader scrolls', async ({ page }) => {
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Landing page' })
  const marked = nav.locator('[aria-current="location"]')
  const scrollTo = (id: string) =>
    page.evaluate((target) => document.getElementById(target)!.scrollIntoView(), id)

  await expect(marked).toHaveCount(0)

  await scrollTo('how-it-works')
  await expect(marked).toHaveText('How it works')

  await scrollTo('how-its-built')
  await expect(marked).toHaveText('How it’s built')

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(marked).toHaveCount(0)
})
