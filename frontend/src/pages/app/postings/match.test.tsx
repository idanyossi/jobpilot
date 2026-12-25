import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { fakeApi, signedInAs, type Reply } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'
import type { Match, Requirement } from './postingsApi'

// The Match on a posting's page, against a fake API. All data is made up.

const POSTING = {
  id: 7,
  company: 'Kettleby Freight',
  title: 'Engineer',
  url: '',
  createdAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  text: 'Go.',
}
const line = (id: number, text: string) => ({
  id,
  section: 'Skills',
  text,
  document: { id: 3, title: 'Resume' },
})
const reason = (text: string, rest: Partial<Requirement> = {}): Requirement => ({
  text,
  mustHave: true,
  verdict: 'shown',
  reason: `Shows ${text}.`,
  lines: [line(1, `Used ${text}`)],
  ...rest,
})
const gap = (text: string): Requirement =>
  reason(text, { verdict: 'not_shown', reason: '', lines: [] })
const ready = (rest: Partial<Extract<Match, { status: 'ready' }>> = {}): Match => ({
  status: 'ready',
  score: 57,
  model: 'some-model',
  finishedAt: '2026-12-03T12:01:00Z',
  requirements: [
    reason('Go'),
    reason('Kafka', { mustHave: false, verdict: 'partly_shown' }),
    gap('Rust'),
  ],
  ...rest,
})
const answer = (match: Match): Reply => ({ status: 200, body: { match } })

/** Opens the posting. `become` changes what the API says about its match from then on. */
async function open(match: Match) {
  let current = match
  const api = fakeApi({
    'GET /api/auth/session': signedInAs('noa@example.com'),
    'GET /api/postings/7': { status: 200, body: { posting: POSTING } },
    'GET /api/postings/7/match': () => answer(current),
    'POST /api/postings/7/match/retry': answer({ status: 'waiting', waitingFor: 'model' }),
  })
  const { user } = renderApp('/app/postings/7')
  const section = await screen.findByRole('region', { name: 'Match' })
  await waitFor(() => expect(section).not.toHaveTextContent('Loading the match'))
  const become = (next: Match) => (current = next)
  return { api, user, section, match: within(section), become }
}

test('a ready match shows its score, reasons with their lines, and gaps', async () => {
  const { section, match } = await open(ready())

  expect(section).toHaveTextContent('Match score: 57 out of 100. Partial match.')
  const [reasons, gaps] = match.getAllByRole('list').filter((l) => !l.parentElement?.closest('li'))
  expect(reasons).toHaveTextContent('Go (must-have)')
  expect(reasons).toHaveTextContent('Shows Go.')
  expect(reasons).toHaveTextContent('Used Go')
  expect(reasons).toHaveTextContent('Kafka (nice-to-have, partly shown)')
  expect(reasons).not.toHaveTextContent('Rust')
  expect(gaps).toHaveTextContent('Rust (must-have)')
  expect(match.getAllByRole('link', { name: 'Resume' })[0]).toHaveAttribute(
    'href',
    '/app/experience/3',
  )
  // It was ready when the page opened: nothing to announce, no warning.
  expect(match.getByRole('status')).toBeEmptyDOMElement()
  expect(section).not.toHaveTextContent('trial result')
})

test('a match made without a real model says so', async () => {
  const { section } = await open(ready({ model: 'fake' }))
  expect(section).toHaveTextContent('This is a trial result, not a real judgement.')
})

test('a match in progress says so, then announces its outcome', async () => {
  const { match, become } = await open({ status: 'waiting', waitingFor: 'lines' })
  const status = match.getByRole('status')
  expect(status).toHaveTextContent('Your experience is still being processed.')
  become(ready())
  await waitFor(
    () =>
      expect(status).toHaveTextContent(
        'The match is ready: score 57 out of 100, partial match, 2 match reasons and 1 gap.',
      ),
    { timeout: 6000 },
  )
}, 10_000)

test.each([
  ['experience', /haven’t added any experience/, 'Add experience', '/app/experience/new'],
  ['failed_lines', /none of your experience lines/, 'Go to your experience', '/app/experience'],
] as const)(
  'waiting for %s explains what to do, with no score',
  async (waitingFor, text, name, href) => {
    const { section, match } = await open({ status: 'waiting', waitingFor })
    expect(section).toHaveTextContent(text)
    expect(section).not.toHaveTextContent('Match score')
    expect(match.getByRole('link', { name })).toHaveAttribute('href', href)
  },
)

test('a failed match gives its reason and can be tried again', async () => {
  const { api, user, section, match } = await open({ status: 'failed', failure: 'Start Ollama.' })
  expect(section).toHaveTextContent('This match couldn’t be worked out. Start Ollama.')

  await user.click(match.getByRole('button', { name: 'Try the match again' }))

  expect(match.getByRole('status')).toHaveTextContent('JobPilot is working out')
  expect(match.getByRole('status')).toHaveFocus()
  expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(1)
})

test('without requirements there is no score', async () => {
  const { section } = await open(ready({ score: undefined, requirements: undefined }))
  expect(section).toHaveTextContent('No score: JobPilot found nothing')
  expect(section).not.toHaveTextContent('out of 100')
})

test('a reason that lost its lines isn’t shown, and one that lost its sentence keeps its lines', async () => {
  const { section } = await open(
    ready({
      requirements: [reason('Go', { reason: '', lines: [] }), reason('Kafka', { reason: '' })],
    }),
  )
  expect(section).toHaveTextContent('1 match reason isn’t shown')
  expect(section).not.toHaveTextContent('Go (')
  expect(section).toHaveTextContent('Used Kafka')
})

test('what the model wrote is shown as text, and unprocessed lines are mentioned', async () => {
  const { section } = await open(ready({ linesMissed: 1, requirements: [reason('<b>Go</b>')] }))
  expect(section).toHaveTextContent('<b>Go</b>')
  expect(section.querySelector('b')).toBeNull()
  expect(section).toHaveTextContent('1 of your lines couldn’t be processed')
})
