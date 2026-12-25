// What the browser checks visit. build-tests/routes.test.ts fails if a route in
// src/routes.tsx is missing here, so a new page can't skip the checks.

/** Every route a visitor can reach, plus an unknown path for the 404 page. */
export const PUBLIC_ROUTES = [
  '/',
  '/signup',
  '/login',
  '/privacy',
  '/terms',
  '/accessibility',
  '/he/accessibility',
  '/no-such-page',
]

/**
 * The signed-in app's routes, plus an unknown path inside it. The checks fake
 * a signed-in session for these (see e2e/fake-api.ts).
 */
export const APP_ROUTES = [
  '/app',
  '/app/experience',
  '/app/experience/new',
  // A document's pages; the fake API (./fake-api.ts) has document 1.
  '/app/experience/1',
  '/app/experience/1/replace',
  '/app/postings',
  '/app/postings/new',
  // A posting's pages; the fake API has job posting 1.
  '/app/postings/1',
  '/app/postings/1/edit',
  '/app/settings',
  '/app/no-such-page',
]

/** Routes that exist only on the dev server, never in the production build. */
export const DEV_ROUTES = ['/style-guide']
