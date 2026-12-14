import { screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { renderApp } from '../../test/render-app'

// The demo as a visitor meets it on `/`: pick a posting, read the result,
// see which lines of Tal's experience are marked. Spec #1, ticket #30.

const demo = () => within(screen.getByRole('region', { name: 'Try it on a sample resume' }))
const reasons = () =>
  within(demo().getByRole('list', { name: 'Match reasons' }))
    .getAllByRole('listitem')
    // Each reason reads as its number, then its text.
    .map((item) => item.textContent!.replace(/^\d+\.\s*/, ''))
const sheet = () => within(demo().getByRole('region', { name: 'Tal’s experience' }))

/** Each line of Tal's experience that is highlighted, with what it says about its citation. */
function highlightedLines() {
  return sheet()
    .queryAllByRole('mark')
    .map((mark) => mark.textContent!.replace(/\s*[\d, ]+(?=Cited)/, ' '))
}

const POSTINGS = [
  {
    choice: /Kettleby Freight/,
    score: 'Match score 86 out of 100',
    word: 'Strong match',
    reasons: [
      'Has built a tracking service in Go and Postgres',
      'Has made a slow Postgres-backed API fast',
      'Has led a small team across time zones',
      'Has run on-call and written runbooks',
    ],
    highlighted: [
      'Built the order-tracking service for a regional grocery delivery app in Go and Postgres. Cited by match reason 1.',
      'Cut checkout API latency from 900 ms to 180 ms by adding query indexes and a read cache. Cited by match reason 2.',
      'Led a team of four engineers across Tel Aviv and Lisbon for 18 months. Cited by match reason 3.',
      'Ran weekly on-call for the payments service and wrote its incident runbooks. Cited by match reason 4.',
      'Mentored two junior developers through their first production releases. Cited by match reason 3.',
    ],
    gap: null,
    announced:
      'Kettleby Freight, senior backend engineer: match score 86 out of 100, strong match, 4 match reasons. 1. Has built a tracking service in Go and Postgres. 2. Has made a slow Postgres-backed API fast. 3. Has led a small team across time zones. 4. Has run on-call and written runbooks.',
  },
  {
    choice: /Fernhollow Health/,
    score: 'Match score 58 out of 100',
    word: 'Partial match',
    reasons: [
      'Has tested a React design system for accessibility',
      'Has built backend services like the portal needs',
    ],
    highlighted: [
      'Built the order-tracking service for a regional grocery delivery app in Go and Postgres. Cited by match reason 2.',
      'Wrote the accessibility test suite for the company’s React design system. Cited by match reason 1.',
    ],
    gap: 'Not in Tal’s experience: Kubernetes',
    announced:
      'Fernhollow Health, full-stack engineer: match score 58 out of 100, partial match, 2 match reasons. 1. Has tested a React design system for accessibility. 2. Has built backend services like the portal needs. Not in Tal’s experience: Kubernetes.',
  },
  {
    choice: /Pebblewick Games/,
    score: 'Match score 21 out of 100',
    word: 'Weak match',
    reasons: ['Has mentored junior developers, which the posting values'],
    highlighted: [
      'Mentored two junior developers through their first production releases. Cited by match reason 1.',
    ],
    gap: 'Not in Tal’s experience: Swift, iOS, game development',
    announced:
      'Pebblewick Games, iOS developer: match score 21 out of 100, weak match, 1 match reason. 1. Has mentored junior developers, which the posting values. Not in Tal’s experience: Swift, iOS, game development.',
  },
]

function expectResult(posting: (typeof POSTINGS)[number]) {
  expect(demo().getByRole('radio', { name: posting.choice })).toBeChecked()
  expect(demo().getByText(posting.word)).toBeVisible()
  expect(demo().getByText(posting.score)).toBeVisible()
  expect(reasons()).toEqual(posting.reasons)
  expect(highlightedLines()).toEqual(posting.highlighted)
  if (posting.gap) expect(demo().getByText(posting.gap)).toBeVisible()
  else expect(demo().queryByText(/^Not in Tal’s experience/)).toBeNull()
}

test('the demo says it is sample data about a fictional person', () => {
  renderApp('/')

  expect(demo().getByText(/Tal Arbel is a fictional backend developer/)).toBeVisible()
  expect(demo().getByText('Sample data. Tal and all three companies are made up.')).toBeVisible()
})

test('the first posting is chosen on load, and nothing is announced yet', () => {
  renderApp('/')

  expect(demo().getAllByRole('radio')).toHaveLength(3)
  expectResult(POSTINGS[0])
  expect(demo().getByRole('status')).toBeEmptyDOMElement()
})

test.each(POSTINGS)(
  'choosing $choice shows its score and reasons, marks the cited lines and announces it',
  async (posting) => {
    const { user } = renderApp('/')
    // Start from another posting, so every choice is a change.
    const other = POSTINGS.find((p) => p !== posting)!
    await user.click(demo().getByRole('radio', { name: other.choice }))

    await user.click(demo().getByRole('radio', { name: posting.choice }))

    expectResult(posting)
    expect(demo().getByRole('status')).toHaveTextContent(posting.announced)
  },
)

test('the arrow keys move between postings', async () => {
  const { user } = renderApp('/')
  const choice = (name: RegExp) => demo().getByRole('radio', { name })

  await user.click(choice(/Kettleby Freight/))
  await user.keyboard('{ArrowDown}')
  expectResult(POSTINGS[1])
  expect(demo().getByRole('status')).toHaveTextContent(POSTINGS[1].announced)

  await user.keyboard('{ArrowDown}')
  expectResult(POSTINGS[2])
  expect(demo().getByRole('status')).toHaveTextContent(POSTINGS[2].announced)
})

test('the demo makes no network request', async () => {
  const { user } = renderApp('/')

  for (const posting of POSTINGS)
    await user.click(demo().getByRole('radio', { name: posting.choice }))

  // Only the app's own question, who is signed in, which every page asks.
  const asked = vi.mocked(fetch).mock.calls.map(([input]) => String(input))
  expect(asked.filter((url) => url !== '/api/auth/session')).toEqual([])
})

test('each posting is named by company and title, and described by its summary', () => {
  renderApp('/')

  const choice = demo().getByRole('radio', { name: 'Fernhollow Health Full-stack engineer' })
  expect(choice).toHaveAccessibleDescription(
    'A patient portal in React, built to WCAG accessibility standards and deployed on Kubernetes.',
  )
})
