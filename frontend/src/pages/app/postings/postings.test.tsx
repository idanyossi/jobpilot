import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { apiError, fakeApi, signedInAs, type Reply } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'
import type { Posting, PostingSummary } from './postingsApi'

// The Job postings pages, driven as a signed-in reader would, against a fake
// API (see src/test/fake-api.ts). All data is made up.

const SESSION = { 'GET /api/auth/session': signedInAs('noa@example.com') }
const TEXT = 'Kettleby Freight is hiring.\n\nYou will:\n- Build billing services in Go.'

const KETTLEBY: Posting = {
  id: 7,
  company: 'Kettleby Freight',
  title: 'Senior Backend Engineer',
  url: 'https://kettleby.example/jobs/42',
  // Midday UTC, so the date is the same in every time zone a test runs in.
  createdAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  text: TEXT,
}
const PANTRY: PostingSummary = {
  id: 8,
  company: 'Pantry Planner',
  title: 'Frontend Developer',
  url: '',
  createdAt: '2026-12-10T12:00:00Z',
  updatedAt: '2026-12-12T12:00:00Z',
}

const ok = (body: unknown): Reply => ({ status: 200, body })
const main = () => within(screen.getByRole('main'))
const mainEl = () => screen.getByRole('main')
const summary = ({ text: _text, ...rest }: Posting): PostingSummary => rest

// ------------------------------------------------------------------ header and list

test('the app header has “Job postings”, marked on the postings’ pages', async () => {
  fakeApi({ ...SESSION, 'GET /api/postings/7': ok({ posting: KETTLEBY }) })
  renderApp('/app/postings/7')
  await screen.findByRole('heading', { level: 1, name: 'Senior Backend Engineer' })

  const nav = within(screen.getByRole('navigation', { name: 'App' }))
  expect(nav.getByRole('link', { name: 'Job postings' })).toHaveAttribute('aria-current', 'page')
  expect(nav.getByRole('link', { name: 'Experience' })).not.toHaveAttribute('aria-current')
})

test('with no job postings, the page says how to add the first', async () => {
  fakeApi(SESSION)
  const { user } = renderApp('/app/postings')

  expect(
    await screen.findByRole('heading', { level: 2, name: 'No job postings yet' }),
  ).toBeVisible()
  await user.click(main().getByRole('link', { name: 'Add your first job posting' }))

  expect(window.location.pathname).toBe('/app/postings/new')
  expect(screen.getByRole('heading', { level: 1, name: 'Add a job posting' })).toBeVisible()
})

test('job postings are listed with their company and date', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/postings': ok({ postings: [PANTRY, summary(KETTLEBY)] }),
  })
  renderApp('/app/postings')

  const list = within(await screen.findByRole('region', { name: 'Your job postings' }))
  const items = list.getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(within(items[0]).getByRole('link', { name: 'Frontend Developer' })).toHaveAttribute(
    'href',
    '/app/postings/8',
  )
  expect(items[0]).toHaveTextContent('Pantry Planner')
  expect(items[0]).toHaveTextContent('Saved 10 December 2026, corrected 12 December 2026')
  expect(items[1]).toHaveTextContent('Saved 3 December 2026')
  expect(items[1]).not.toHaveTextContent('corrected')
  expect(main().getByRole('link', { name: 'Add a job posting' })).toHaveAttribute(
    'href',
    '/app/postings/new',
  )
})

test('while the list loads the page says so, and when it can’t load it can try again', async () => {
  let failing = true
  fakeApi({
    ...SESSION,
    'GET /api/postings': () =>
      failing
        ? { status: 500, body: { error: 'x', code: 'internal' } }
        : ok({ postings: [PANTRY] }),
  })
  const { user } = renderApp('/app/postings')

  expect(await screen.findByText('Loading your job postings…')).toBeVisible()
  expect(await screen.findByText(/JobPilot didn’t answer/)).toBeVisible()
  failing = false
  await user.click(main().getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('link', { name: 'Frontend Developer' })).toBeVisible()
})

test('a session that ended elsewhere is sent back through login', async () => {
  fakeApi({ ...SESSION, 'GET /api/postings': apiError(401, 'unauthorized', 'Log in.') })
  renderApp('/app/postings')

  const link = await screen.findByRole('link', { name: 'Log in again' })
  expect(link).toHaveAttribute('href', '/login?next=%2Fapp%2Fpostings')
  expect(mainEl()).toHaveTextContent('to see your job postings.')
})

// ------------------------------------------------------------------ adding

test('adding a job posting sends it and opens its page', async () => {
  const api = fakeApi({
    ...SESSION,
    'POST /api/postings': { status: 201, body: { posting: KETTLEBY } },
    'GET /api/postings/7': ok({ posting: KETTLEBY }),
  })
  const { user } = renderApp('/app/postings/new')

  await user.type(await screen.findByLabelText('Company'), '  Kettleby Freight ')
  await user.type(screen.getByLabelText('Title'), 'Senior Backend Engineer')
  await user.type(screen.getByLabelText('Link (optional)'), 'https://kettleby.example/jobs/42')
  await user.click(screen.getByLabelText('Text of the job posting'))
  await user.paste(TEXT)
  await user.click(screen.getByRole('button', { name: 'Save job posting' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Senior Backend Engineer' }),
  ).toBeVisible()
  expect(window.location.pathname).toBe('/app/postings/7')
  expect(api.calls).toContainEqual({
    method: 'POST',
    path: '/api/postings',
    body: {
      company: 'Kettleby Freight',
      title: 'Senior Backend Engineer',
      url: 'https://kettleby.example/jobs/42',
      text: TEXT,
    },
  })
  // The page's own region; the match below has another.
  expect(screen.getAllByRole('status')[0]).toHaveTextContent('Saved. It’s in your list now.')
})

test('the form checks each field before sending, and goes to the first to fix', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/postings/new')

  await user.type(await screen.findByLabelText('Link (optional)'), 'javascript:alert(1)')
  await user.click(screen.getByRole('button', { name: 'Save job posting' }))

  const company = screen.getByLabelText('Company')
  expect(company).toHaveFocus()
  expect(company).toBeInvalid()
  expect(company).toHaveAccessibleDescription(/Give the company’s name/)
  expect(screen.getByLabelText('Title')).toHaveAccessibleDescription(/Give the posting’s title/)
  expect(screen.getByLabelText('Link (optional)')).toHaveAccessibleDescription(
    /Use a link that starts with http:\/\/ or https:\/\//,
  )
  expect(screen.getByLabelText('Text of the job posting')).toHaveAccessibleDescription(
    'Paste it here. Up to 100 KB. Paste the text of the job posting.',
  )
  expect(screen.getByRole('status')).toHaveTextContent(/Give the company’s name.*Paste the text/)
  expect(api.calls.filter((c) => c.method === 'POST')).toEqual([])

  // Fixing a field clears its error; nothing new is raised while typing.
  await user.type(company, 'Kettleby Freight')
  expect(company).toBeValid()
  expect(screen.getByLabelText('Title')).toBeInvalid()
})

test.each([
  ['http://kettleby.example/a', true],
  ['HTTPS://kettleby.example', true],
  ['ftp://kettleby.example/a', false],
  ['kettleby.example/jobs', false],
  ['https://user:pw@kettleby.example', false],
  ['data:text/html,<b>x</b>', false],
])('the link %s is %s', async (link, accepted) => {
  const api = fakeApi({
    ...SESSION,
    'POST /api/postings': { status: 201, body: { posting: KETTLEBY } },
    'GET /api/postings/7': ok({ posting: KETTLEBY }),
  })
  const { user } = renderApp('/app/postings/new')
  await user.type(await screen.findByLabelText('Company'), 'Kettleby Freight')
  await user.type(screen.getByLabelText('Title'), 'Engineer')
  await user.type(screen.getByLabelText('Link (optional)'), link)
  await user.type(screen.getByLabelText('Text of the job posting'), 'Build things.')
  await user.click(screen.getByRole('button', { name: 'Save job posting' }))

  await waitFor(() => expect(api.calls.some((c) => c.method === 'POST')).toBe(accepted))
  if (!accepted) expect(screen.getByLabelText('Link (optional)')).toBeInvalid()
})

test('the API’s reason for refusing a field is shown at that field', async () => {
  fakeApi({
    ...SESSION,
    'POST /api/postings': apiError(400, 'url_invalid', 'Use a link that starts with https://.'),
  })
  const { user } = renderApp('/app/postings/new')
  await user.type(await screen.findByLabelText('Company'), 'Kettleby Freight')
  await user.type(screen.getByLabelText('Title'), 'Engineer')
  await user.type(screen.getByLabelText('Text of the job posting'), 'Build things.')
  await user.click(screen.getByRole('button', { name: 'Save job posting' }))

  const link = screen.getByLabelText('Link (optional)')
  await waitFor(() => expect(link).toHaveFocus())
  expect(link).toHaveAccessibleDescription(/Use a link that starts with https:\/\/\./)
})

test('when the API fails, the form says so and keeps what was typed', async () => {
  fakeApi({
    ...SESSION,
    'POST /api/postings': { status: 500, body: { code: 'internal', error: 'x' } },
  })
  const { user } = renderApp('/app/postings/new')
  await user.type(await screen.findByLabelText('Company'), 'Kettleby Freight')
  await user.type(screen.getByLabelText('Title'), 'Engineer')
  await user.type(screen.getByLabelText('Text of the job posting'), 'Build things.')
  await user.click(screen.getByRole('button', { name: 'Save job posting' }))

  expect(await screen.findByText(/JobPilot didn’t answer/)).toBeVisible()
  expect(screen.getByLabelText('Company')).toHaveValue('Kettleby Freight')
  expect(screen.getByLabelText('Text of the job posting')).toHaveValue('Build things.')
})

// ------------------------------------------------------------------ a posting

test('a posting’s page shows its text as text, with its line breaks, and a link that opens safely', async () => {
  const hostile = {
    ...KETTLEBY,
    text: '<img src=x onerror=alert(1)>\n<b>bold</b>\n\nSecond paragraph',
  }
  fakeApi({ ...SESSION, 'GET /api/postings/7': ok({ posting: hostile }) })
  renderApp('/app/postings/7')

  const sheet = within(await screen.findByRole('region', { name: 'Text of the job posting' }))
  const text = sheet.getByText(/^<img src=x/)
  // Never parsed as markup: the characters are all there, and no element came of them.
  expect(text.textContent).toBe(hostile.text)
  expect(text.querySelector('img, b')).toBeNull()
  expect(text).toHaveClass('whitespace-pre-wrap')

  expect(main().getByText('Kettleby Freight')).toBeVisible()
  expect(main().getByText('Saved 3 December 2026')).toBeVisible()
  const link = main().getByRole('link', { name: /Open the job posting at kettleby\.example/ })
  expect(link).toHaveAttribute('href', 'https://kettleby.example/jobs/42')
  expect(link).toHaveAttribute('target', '_blank')
  expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  expect(link).toHaveAccessibleName(/\(opens in a new tab\)$/)
})

test('a posting with no link has none shown, and a link that isn’t http or https is never made clickable', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/postings/7': ok({ posting: { ...KETTLEBY, url: '' } }),
    'GET /api/postings/8': ok({ posting: { ...PANTRY, url: 'javascript:alert(1)', text: 'x' } }),
  })
  const first = renderApp('/app/postings/7')
  await screen.findByRole('heading', { level: 1, name: 'Senior Backend Engineer' })
  expect(main().queryByRole('link', { name: /Open the job posting/ })).not.toBeInTheDocument()
  first.unmount()

  renderApp('/app/postings/8')
  await screen.findByRole('heading', { level: 1, name: 'Frontend Developer' })
  expect(document.querySelector('a[href^="javascript"]')).toBeNull()
})

test('the match comes between the actions and the text', async () => {
  fakeApi({ ...SESSION, 'GET /api/postings/7': ok({ posting: KETTLEBY }) })
  renderApp('/app/postings/7')
  await screen.findByRole('heading', { level: 1, name: 'Senior Backend Engineer' })
  expect(
    main()
      .getAllByRole('region')
      .map((r) => r.querySelector('h2')?.textContent),
  ).toEqual(['Match', 'Text of the job posting'])
})

test('correcting a posting starts from what is saved, and saves the changes', async () => {
  const fixed = { ...KETTLEBY, title: 'Staff Engineer' }
  let saved = false
  const api = fakeApi({
    ...SESSION,
    'GET /api/postings/7': () => ok({ posting: saved ? fixed : KETTLEBY }),
    'PUT /api/postings/7': () => {
      saved = true
      return ok({ posting: fixed })
    },
  })
  const { user } = renderApp('/app/postings/7')
  await user.click(await screen.findByRole('link', { name: 'Correct this job posting' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Correct “Senior Backend Engineer”' }),
  ).toBeVisible()
  const title = screen.getByLabelText('Title')
  expect(title).toHaveValue('Senior Backend Engineer')
  expect(screen.getByLabelText('Link (optional)')).toHaveValue('https://kettleby.example/jobs/42')
  expect(screen.getByLabelText('Text of the job posting')).toHaveValue(TEXT)

  await user.clear(title)
  await user.type(title, 'Staff Engineer')
  await user.click(screen.getByRole('button', { name: 'Save changes' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Staff Engineer' }))
  expect(api.calls).toContainEqual({
    method: 'PUT',
    path: '/api/postings/7',
    body: { company: 'Kettleby Freight', title: 'Staff Engineer', url: KETTLEBY.url, text: TEXT },
  })
})

test('deleting asks first, offers a way out, then removes the posting', async () => {
  const api = fakeApi({
    ...SESSION,
    'GET /api/postings/7': ok({ posting: KETTLEBY }),
    'DELETE /api/postings/7': { status: 204 },
  })
  const { user } = renderApp('/app/postings/7')

  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  const dialog = within(
    screen.getByRole('dialog', { name: 'Delete “Senior Backend Engineer at Kettleby Freight”?' }),
  )
  expect(dialog.getByRole('button', { name: 'Keep it' })).toHaveFocus()
  await user.click(dialog.getByRole('button', { name: 'Keep it' }))
  expect(api.calls.filter((c) => c.method === 'DELETE')).toEqual([])

  await user.click(main().getByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete job posting' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Job postings' })).toBeVisible()
  expect(window.location.pathname).toBe('/app/postings')
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent(
      'Deleted “Senior Backend Engineer at Kettleby Freight”.',
    ),
  )
})

test('a failed delete says so in the dialog and can be tried again', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/postings/7': ok({ posting: KETTLEBY }),
    'DELETE /api/postings/7': { status: 500, body: { code: 'internal', error: 'x' } },
  })
  const { user } = renderApp('/app/postings/7')
  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete job posting' }))

  const dialog = within(screen.getByRole('dialog'))
  expect(await dialog.findByText(/JobPilot didn’t answer/)).toBeVisible()
  expect(dialog.getByRole('button', { name: 'Delete job posting' })).toBeVisible()
})

test('a posting that doesn’t exist, or isn’t yours, is not found', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/postings/99': apiError(404, 'not_found', 'No such job posting.'),
  })
  const { user } = renderApp('/app/postings/99')

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Job posting not found' }),
  ).toBeVisible()
  await user.click(main().getByRole('link', { name: 'All job postings' }))
  expect(window.location.pathname).toBe('/app/postings')
})

test('the pages say “job posting”, never “job” or “listing”', async () => {
  fakeApi({ ...SESSION, 'GET /api/postings': ok({ postings: [PANTRY] }) })
  renderApp('/app/postings')
  await screen.findByRole('link', { name: 'Frontend Developer' })
  expect(mainEl()).not.toHaveTextContent(/\blistings?\b/i)
  expect(mainEl().textContent?.match(/\bjobs?\b(?! postings?)/i)).toBeNull()
})
