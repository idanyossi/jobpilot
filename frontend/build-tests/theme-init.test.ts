// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { expect, test } from 'vitest'

// The inline script in index.html applies a stored choice before first paint.
// It runs before any module loads, so it's tested here on its own.
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')
// The first attribute-less <script> in the file is that one.
const start = html.indexOf('<script>') + '<script>'.length
const script = html.slice(start, html.indexOf('</script>', start))

function themeAfterLoad(getItem: (key: string) => string | null) {
  const dataset: Record<string, string> = {}
  runInNewContext(script, {
    localStorage: { getItem },
    document: { documentElement: { dataset } },
  })
  return dataset.theme
}

const stored = (value: string) => (key: string) => (key === 'theme' ? value : null)

test.each(['light', 'dark'])('a stored %s choice is applied before first paint', (value) => {
  expect(themeAfterLoad(stored(value))).toBe(value)
})

test('without a stored choice, or with an unknown one, the system theme stays', () => {
  expect(themeAfterLoad(() => null)).toBeUndefined()
  expect(themeAfterLoad(stored('sepia'))).toBeUndefined()
})

test('blocked storage does not break the page', () => {
  const blocked = () => {
    throw new Error('SecurityError')
  }
  expect(themeAfterLoad(blocked)).toBeUndefined()
})
