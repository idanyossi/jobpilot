// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { build, type Rollup } from 'vite'
import { beforeAll, expect, test, vi } from 'vitest'

let files: (Rollup.OutputChunk | Rollup.OutputAsset)[] = []

// Builds the real app in memory, the way `vite build` does, once for every test here.
beforeAll(async () => {
  // Vitest sets NODE_ENV=test, which would make Vite produce a development build.
  vi.stubEnv('NODE_ENV', 'production')

  const result = await build({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  })
  files = [result].flat().flatMap((r) => ('output' in r ? r.output : []))
  vi.unstubAllEnvs()
}, 60_000)

test('the production bundle does not contain the style guide', () => {
  const code = files.map((file) => (file.type === 'chunk' ? file.code : '')).join('')

  // Control: a public page is in there, so the search below is meaningful.
  expect(code).toContain('Privacy policy')
  expect(code).not.toContain('Style guide')
  expect(code).not.toContain('/style-guide')
})

test('the stored theme is applied before any stylesheet or module', () => {
  const page = files.find(
    (file): file is Rollup.OutputAsset => file.type === 'asset' && file.fileName === 'index.html',
  )
  const html = String(page?.source)
  const script = html.indexOf("localStorage.getItem('theme')")

  expect(script).toBeGreaterThan(-1)
  expect(script).toBeLessThan(html.indexOf('rel="stylesheet"'))
  expect(script).toBeLessThan(html.indexOf('type="module"'))
})

test('the fonts ship with the app and the CSS loads nothing from another origin', () => {
  const fonts = files.filter(
    (file): file is Rollup.OutputAsset => file.type === 'asset' && file.fileName.endsWith('.woff2'),
  )
  expect(fonts.map((file) => file.names[0]).sort()).toEqual([
    'alegreya-latin-400-italic.woff2',
    'alegreya-latin-400-normal.woff2',
    'alegreya-latin-600-normal.woff2',
    'alegreya-latin-700-normal.woff2',
    'alegreya-sans-latin-400-normal.woff2',
    'alegreya-sans-latin-700-normal.woff2',
    'noto-sans-hebrew-hebrew-400-normal.woff2',
    'noto-sans-hebrew-hebrew-700-normal.woff2',
  ])

  const css = files
    .filter((file) => file.type === 'asset' && file.fileName.endsWith('.css'))
    .map((file) => String((file as Rollup.OutputAsset).source))
    .join('')
  expect(css).toContain('font-family:Alegreya')
  expect(css).not.toMatch(/url\(\s*['"]?(?:https?:)?\/\//)
})

test('the preloaded fonts are the very files the stylesheet loads', () => {
  const text = (name: (file: string) => boolean) =>
    files
      .filter((file) => file.type === 'asset' && name(file.fileName))
      .map((file) => String((file as Rollup.OutputAsset).source))
      .join('')
  const css = text((file) => file.endsWith('.css'))
  const preloaded = [
    ...text((file) => file === 'index.html').matchAll(/rel="preload"\s+href="([^"]+\.woff2)"/g),
  ].map(([, href]) => href)

  expect(preloaded).toHaveLength(3)
  for (const href of preloaded) expect(css).toContain(href)
})
