// @vitest-environment node
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { expect, test, vi } from 'vitest'

// Builds the real app in memory, the way `vite build` does, and reads the bundle.
test('the production bundle does not contain the style guide', { timeout: 60_000 }, async () => {
  // Vitest sets NODE_ENV=test, which would make Vite produce a development build.
  vi.stubEnv('NODE_ENV', 'production')

  const result = await build({
    root: fileURLToPath(new URL('..', import.meta.url)),
    logLevel: 'silent',
    build: { write: false },
  })

  const code = [result]
    .flat()
    .flatMap((r) => ('output' in r ? r.output : []))
    .map((file) => (file.type === 'chunk' ? file.code : ''))
    .join('')

  // Control: a public page is in there, so the search below is meaningful.
  expect(code).toContain('Privacy policy')
  expect(code).not.toContain('Style guide')
  expect(code).not.toContain('/style-guide')
})
