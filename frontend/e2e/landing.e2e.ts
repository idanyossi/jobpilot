import { expect, test } from '@playwright/test'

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
