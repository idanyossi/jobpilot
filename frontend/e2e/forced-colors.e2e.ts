import { expect, test } from '@playwright/test'

// Windows contrast themes ("forced colours") repaint the page with the
// system's own colours, which axe doesn't judge.
test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'forced colours are emulated in Chromium')
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
})

test('cited lines stay readable and only they carry a start rule', async ({ page }) => {
  await page.goto('/#demo')
  const sheet = page.getByRole('region', { name: 'Tal’s experience' })
  const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)

  const cited = await sheet
    .locator('mark')
    .first()
    .evaluate((mark) => {
      const style = getComputedStyle(mark)
      return {
        text: style.color,
        fill: style.backgroundColor,
        // "auto" would paint a page-coloured plate behind the text.
        adjust: style.getPropertyValue('forced-color-adjust'),
      }
    })
  // A real fill, which the text stands out from.
  expect(cited.adjust).toBe('none')
  expect(cited.fill).not.toBe('rgba(0, 0, 0, 0)')
  expect(cited.text).not.toBe(cited.fill)

  const uncited = sheet.getByRole('listitem').filter({ hasNot: page.locator('mark') })
  await expect(uncited).toHaveCSS('border-inline-start-color', canvas)
})

test('the primary buttons keep an edge', async ({ page }) => {
  await page.goto('/signup')

  for (const button of [
    page.getByRole('banner').getByRole('link', { name: 'Sign up' }),
    page.getByRole('form').getByRole('button', { name: 'Sign up' }),
  ]) {
    await expect(button).toHaveCSS('border-top-style', 'solid')
    await expect(button).toHaveCSS('border-top-width', '1px')
  }
})
