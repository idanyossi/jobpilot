// @vitest-environment node
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { APP_ROUTES, DEV_ROUTES, PUBLIC_ROUTES } from '../e2e/routes.ts'

test('the browser checks visit every route of the app', () => {
  const source = readFileSync(new URL('../src/routes.tsx', import.meta.url), 'utf8')
  const declared = [...source.matchAll(/<Route\s+path="([^"]+)"/g)].map(([, path]) => path)

  // A `*` route is a 404 page, which the checks reach through an unknown address.
  expect([...PUBLIC_ROUTES, ...APP_ROUTES, ...DEV_ROUTES].sort()).toEqual(
    declared
      .map((path) =>
        path
          .replace(/\*$/, 'no-such-page')
          .replace(/^no-such-page$/, '/no-such-page')
          // A route with an id is checked with document 1 (see e2e/fake-api.ts).
          .replace(':id', '1'),
      )
      .sort(),
  )
})
