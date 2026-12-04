// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DEV_ROUTES, PUBLIC_ROUTES } from '../e2e/routes.ts'

test('the browser checks visit every route of the app', () => {
  const source = readFileSync(new URL('../src/routes.tsx', import.meta.url), 'utf8')
  const declared = [...source.matchAll(/<Route\s+path="([^"]+)"/g)].map(([, path]) => path)

  // `*` is the 404 page, which the checks reach through an unknown address.
  expect([...PUBLIC_ROUTES, ...DEV_ROUTES].sort()).toEqual(
    declared.map((path) => (path === '*' ? '/no-such-page' : path)).sort(),
  )
})
