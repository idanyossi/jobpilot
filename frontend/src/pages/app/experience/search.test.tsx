import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { apiError, fakeApi, signedInAs, type Call, type Reply } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'
import type { DocumentSummary, LineStatus, SearchResult } from './experienceApi'

// "Search your experience", driven as a signed-in reader would, against a
// fake API. All data is made up.

const SEARCH = 'POST /api/experience/search'

const resume = (lineStatus: Partial<Record<LineStatus, number>>): DocumentSummary => {
  const counts = { pending: 0, embedded: 0, failed: 0, ...lineStatus }
  return {
    id: 7,
    title: 'Resume, backend roles',
    kind: 'resume',
    createdAt: '2026-12-03T12:00:00Z',
    updatedAt: '2026-12-03T12:00:00Z',
    lineCount: counts.pending + counts.embedded + counts.failed,
    lineStatus: counts,
  }
}

const TEAM: SearchResult = {
  id: 102,
  section: 'Kettleby Freight — Senior Backend Engineer, 2023–present',
  text: 'Led a team of 4 engineers.',
  similarity: 0.8731,
  document: { id: 7, title: 'Resume, backend roles' },
  alsoIn: [],
}
const SKILLS: SearchResult = {
  id: 103,
  section: '',
  text: 'Go, PostgreSQL',
  similarity: -0.123,
  document: { id: 7, title: 'Resume, backend roles' },
  alsoIn: [],
}

const found = (...results: SearchResult[]): Reply => ({ status: 200, body: { results } })

/** Opens the Experience page with one document and the given search answer. */
async function open(search: Reply | ((call: Call) => Reply), doc = resume({ embedded: 3 })) {
  const api = fakeApi({
    'GET /api/auth/session': signedInAs('noa@example.com'),
    'GET /api/experience/documents': { status: 200, body: { documents: [doc] } },
    [SEARCH]: search,
  })
  const { user } = renderApp('/app/experience')
  const form = within(await screen.findByRole('search', { name: 'Search your experience' }))
  const field = form.getByRole('searchbox', { name: 'What to look for' })
  const searches = () => api.calls.filter((call) => call.path === '/api/experience/search')
  return { user, field, button: form.getByRole('button', { name: 'Search' }), searches }
}

/** The search's own live region; the page has another for its documents. */
const status = () =>
  within(screen.getByRole('region', { name: 'Search your experience' })).getByRole('status')
const lines = async () =>
  within(await screen.findByRole('region', { name: 'Nearest lines' })).getAllByRole('listitem')

test('results show the line, its section, its document and its similarity, in order', async () => {
  const { user, field, searches } = await open(found(TEAM, SKILLS))

  await user.type(field, '  led a team {Enter}')

  const [first, second] = await lines()
  expect(first).toHaveTextContent('Led a team of 4 engineers.')
  expect(first).toHaveTextContent('Kettleby Freight — Senior Backend Engineer, 2023–present')
  expect(first).toHaveTextContent('Similarity 0.87')
  expect(within(first).getByRole('link', { name: 'Resume, backend roles' })).toHaveAttribute(
    'href',
    '/app/experience/7',
  )
  expect(first).not.toHaveTextContent('also in')
  expect(second).toHaveTextContent('Similarity −0.12')
  expect(status()).toHaveTextContent('2 lines for “led a team”, nearest first.')
  expect(searches().map((call) => call.body)).toEqual([{ query: 'led a team' }])
  // What someone searches for stays out of the address.
  expect(window.location.search).toBe('')
})

test('a line in several documents names them, and folds a long list away', async () => {
  const docs = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: 20 + i, title: `Resume ${i + 1}` }))
  const { user, field } = await open(
    found({ ...TEAM, alsoIn: docs(3) }, { ...SKILLS, alsoIn: docs(12) }),
  )

  await user.type(field, 'led a team{Enter}')

  const [few, many] = await lines()
  expect(few).toHaveTextContent('In Resume, backend roles, also in Resume 1, Resume 2 and Resume 3')
  expect(within(few).getByRole('link', { name: 'Resume 3' })).toHaveAttribute(
    'href',
    '/app/experience/22',
  )
  expect(within(many).getByText('Also in 12 other documents')).toBeVisible()
  expect(within(many).getByText('Resume 12')).not.toBeVisible()
  await user.click(within(many).getByText('Also in 12 other documents'))
  expect(within(many).getByRole('link', { name: 'Resume 12' })).toBeVisible()
})

test('an empty or far too long search is stopped at the field', async () => {
  const { user, field, button, searches } = await open(found())

  await user.click(button)

  expect(field).toHaveFocus()
  expect(field).toHaveAccessibleDescription(
    expect.stringContaining('Type what to look for, such as “led a team”.'),
  )
  expect(status()).toHaveTextContent('Type what to look for')
  await user.type(field, 'a')
  expect(field).not.toHaveAttribute('aria-invalid')

  await user.clear(field)
  await user.click(field)
  await user.paste('é'.repeat(501))
  await user.click(button)
  expect(field).toHaveAccessibleDescription(expect.stringContaining('at most 500 characters'))
  expect(searches()).toEqual([])
})

test.each([
  [
    'all waiting',
    resume({ pending: 3 }),
    'Nothing to search yet: your lines are still waiting to be processed.',
  ],
  ['all failed', resume({ failed: 3 }), 'Nothing to search yet: your lines couldn’t be processed.'],
  ['processed', resume({ embedded: 3 }), 'No lines found for “led a team”. Try other words.'],
])('no results, with the lines %s, says why', async (_, doc, message) => {
  const { user, field } = await open(found(), doc)

  await user.type(field, 'led a team{Enter}')

  await waitFor(() => expect(status()).toHaveTextContent(message))
  expect(screen.queryByRole('region', { name: 'Nearest lines' })).not.toBeInTheDocument()
})

test('lines the search couldn’t cover are counted', async () => {
  const { user, field } = await open(found(TEAM), resume({ embedded: 1, pending: 1, failed: 1 }))

  await user.type(field, 'led a team{Enter}')

  await waitFor(() => expect(status()).toHaveTextContent('1 line for “led a team”.'))
  expect(status()).toHaveTextContent(
    '2 of your 3 lines aren’t processed, so this search didn’t cover them.',
  )
})

test.each([
  [
    'the model’s reason',
    apiError(503, 'embedder_failed', 'The local model isn’t running. Start it, then try again.'),
    'The local model isn’t running. Start it, then try again.',
  ],
  [
    'an internal error',
    apiError(500, 'internal', 'Something went wrong on our side.'),
    'JobPilot didn’t answer. Check your connection and try again.',
  ],
])('when a search fails, %s takes the old results’ place', async (_, reply, message) => {
  let answer: Reply = found(TEAM)
  const { user, field, button } = await open(() => answer)
  await user.type(field, 'led a team{Enter}')
  await lines()

  answer = reply
  await user.click(button)

  await waitFor(() => expect(status()).toHaveTextContent(message))
  expect(screen.queryByText(TEAM.text)).not.toBeInTheDocument()
  // The reader can try the same words again.
  answer = found(TEAM)
  await user.click(button)
  expect(await lines()).toHaveLength(1)
})

test('a session that ended elsewhere is sent back through login', async () => {
  const { user, field } = await open(apiError(401, 'not_signed_in', 'You’re not logged in.'))

  await user.type(field, 'led a team{Enter}')

  expect(await screen.findByRole('link', { name: 'Log in again' })).toHaveAttribute(
    'href',
    '/login?next=%2Fapp%2Fexperience',
  )
})

test('with no documents there is nothing to search, so no search box', async () => {
  fakeApi({ 'GET /api/auth/session': signedInAs('noa@example.com') })
  renderApp('/app/experience')

  expect(await screen.findByRole('heading', { name: 'No experience yet' })).toBeVisible()
  expect(screen.queryByRole('search')).not.toBeInTheDocument()
})
