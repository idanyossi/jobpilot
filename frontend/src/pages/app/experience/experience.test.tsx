import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { apiError, fakeApi, signedInAs, type Reply } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'
import type { DocumentSummary, ExperienceDocument, ExperienceLine } from './experienceApi'
import { REFRESH_MS } from './useLoad'

// The Experience pages, driven as a signed-in reader would, against a fake
// API (see src/test/fake-api.ts). All data is made up.

const SESSION = { 'GET /api/auth/session': signedInAs('noa@example.com') }
const KETTLEBY = 'Kettleby Freight — Senior Backend Engineer, 2023–present'

const line = (id: number, position: number, section: string, text: string): ExperienceLine => ({
  id,
  position,
  section,
  text,
  status: 'pending',
})

const RESUME: ExperienceDocument = {
  id: 7,
  title: 'Resume, backend roles',
  kind: 'resume',
  // Midday UTC, so the date is the same in every time zone a test runs in.
  createdAt: '2026-12-03T12:00:00Z',
  updatedAt: '2026-12-03T12:00:00Z',
  lineCount: 3,
  lineStatus: { pending: 3, embedded: 0, failed: 0 },
  text: '## Kettleby Freight — Senior Backend Engineer, 2023–present\n- Cut checkout API latency.\n- Led a team of 4.\n\n## Skills\nGo, PostgreSQL',
  lines: [
    line(101, 0, KETTLEBY, 'Cut checkout API latency from 900 ms to 180 ms.'),
    line(102, 1, KETTLEBY, 'Led a team of 4 engineers.'),
    line(103, 2, 'Skills', 'Go, PostgreSQL'),
  ],
}

const summary = ({ text: _text, lines: _lines, ...rest }: ExperienceDocument): DocumentSummary =>
  rest

const PROJECT: DocumentSummary = {
  id: 8,
  title: 'Pantry Planner',
  kind: 'project',
  createdAt: '2026-12-10T12:00:00Z',
  updatedAt: '2026-12-12T12:00:00Z',
  lineCount: 1,
  lineStatus: { pending: 1, embedded: 0, failed: 0 },
}

const ok = (body: unknown): Reply => ({ status: 200, body })
const main = () => within(screen.getByRole('main'))

// ------------------------------------------------------------------ list

test('with no documents, the page says where to start', async () => {
  fakeApi(SESSION)
  const { user } = renderApp('/app/experience')

  expect(await screen.findByRole('heading', { level: 2, name: 'No experience yet' })).toBeVisible()
  await user.click(main().getByRole('link', { name: 'Add your resume' }))

  expect(window.location.pathname).toBe('/app/experience/new')
  expect(
    screen.getByRole('heading', { level: 1, name: 'Add an experience document' }),
  ).toBeVisible()
})

test('documents are listed with their kind, date and lines waiting to be processed', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents': ok({ documents: [PROJECT, summary(RESUME)] }),
  })
  renderApp('/app/experience')

  const list = within(await screen.findByRole('region', { name: 'Your documents' }))
  const items = list.getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(within(items[0]).getByRole('link', { name: 'Pantry Planner' })).toHaveAttribute(
    'href',
    '/app/experience/8',
  )
  expect(items[0]).toHaveTextContent(
    'Project write-up, added 10 December 2026, replaced 12 December 2026',
  )
  expect(items[0]).toHaveTextContent('1 line, waiting to be processed.')
  expect(items[1]).toHaveTextContent('Resume, added 3 December 2026')
  expect(items[1]).toHaveTextContent('3 lines, all waiting to be processed.')
  expect(main().getByRole('link', { name: 'Add an experience document' })).toBeVisible()
})

test('when the list can’t load, the page says so and can try again', async () => {
  let down = true
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents': () =>
      down
        ? apiError(500, 'internal', 'Something went wrong on our side.')
        : ok({ documents: [PROJECT] }),
  })
  const { user } = renderApp('/app/experience')

  expect(
    await screen.findByText('JobPilot didn’t answer. Check your connection and try again.'),
  ).toBeVisible()
  down = false
  await user.click(main().getByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('link', { name: 'Pantry Planner' })).toBeVisible()
})

test('a session that ended elsewhere is sent back through login', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents': apiError(401, 'not_signed_in', 'You’re not logged in.'),
  })
  renderApp('/app/experience')

  const link = await screen.findByRole('link', { name: 'Log in again' })
  expect(link).toHaveAttribute('href', '/login?next=%2Fapp%2Fexperience')
})

// ------------------------------------------------------------------ adding

test('adding a document sends it and shows its lines under their headings', async () => {
  const api = fakeApi({
    ...SESSION,
    'POST /api/experience/documents': { status: 201, body: { document: RESUME } },
    'GET /api/experience/documents/7': ok({ document: RESUME }),
  })
  const { user } = renderApp('/app/experience/new')

  await user.type(await screen.findByRole('textbox', { name: 'Title' }), '  Resume, backend roles ')
  await user.click(main().getByRole('radio', { name: 'Project write-up' }))
  await user.click(main().getByRole('radio', { name: 'Resume' }))
  await user.type(main().getByRole('textbox', { name: 'Text' }), 'Cut checkout API latency.')
  await user.click(main().getByRole('button', { name: 'Add document' }))

  expect(await screen.findByRole('heading', { level: 1, name: RESUME.title })).toBeVisible()
  expect(api.calls).toContainEqual({
    method: 'POST',
    path: '/api/experience/documents',
    body: { title: 'Resume, backend roles', kind: 'resume', text: 'Cut checkout API latency.' },
  })
  expect(window.location.pathname).toBe('/app/experience/7')
  expect(screen.getByRole('status')).toHaveTextContent(
    'Added. Check the lines JobPilot found, below.',
  )
  expect(main().getByText(/3 lines, all waiting to be processed\./)).toBeVisible()

  const sheet = within(main().getByRole('region', { name: 'Lines JobPilot found' }))
  expect(sheet.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    KETTLEBY,
    'Skills',
  ])
  const [kettleby, skills] = sheet.getAllByRole('list')
  expect(
    within(kettleby)
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual(['Cut checkout API latency from 900 ms to 180 ms.', 'Led a team of 4 engineers.'])
  expect(within(skills).getByRole('listitem')).toHaveTextContent('Go, PostgreSQL')
  expect(sheet.getByText('waiting to be processed')).toBeVisible()
  // The Experience link in the header stays marked on a document's page.
  expect(
    within(screen.getByRole('navigation', { name: 'App' })).getByRole('link', {
      name: 'Experience',
    }),
  ).toHaveAttribute('aria-current', 'page')
})

test('the form checks the title and text before sending, and goes to the first to fix', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/experience/new')

  await user.click(await screen.findByRole('button', { name: 'Add document' }))

  const title = main().getByRole('textbox', { name: 'Title' })
  expect(title).toHaveFocus()
  expect(title).toHaveAccessibleDescription(
    expect.stringContaining('Give it a title, such as “Resume, backend roles”.'),
  )
  expect(main().getByRole('textbox', { name: 'Text' })).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('status')).toHaveTextContent(
    'Give it a title, such as “Resume, backend roles”. Paste the text of your resume or write-up, or upload a .txt or .md file.',
  )
  expect(api.calls.filter((c) => c.method === 'POST')).toEqual([])

  // Fixing a field clears its error as you type.
  await user.type(title, 'Resume')
  expect(title).not.toHaveAttribute('aria-invalid')
})

test('the API’s reason for refusing the text is shown at the text', async () => {
  fakeApi({
    ...SESSION,
    'POST /api/experience/documents': apiError(
      400,
      'no_lines',
      'JobPilot found no lines to keep in that text. Add your bullets or paragraphs.',
    ),
  })
  const { user } = renderApp('/app/experience/new')

  await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Resume')
  await user.type(main().getByRole('textbox', { name: 'Text' }), '---')
  await user.click(main().getByRole('button', { name: 'Add document' }))

  const text = main().getByRole('textbox', { name: 'Text' })
  await waitFor(() => expect(text).toHaveFocus())
  expect(text).toHaveAccessibleDescription(expect.stringContaining('found no lines to keep'))
})

test('when the API fails, the form says so and keeps what was typed', async () => {
  fakeApi({
    ...SESSION,
    'POST /api/experience/documents': apiError(500, 'internal', 'Something went wrong.'),
  })
  const { user } = renderApp('/app/experience/new')

  await user.type(await screen.findByRole('textbox', { name: 'Title' }), 'Resume')
  await user.type(main().getByRole('textbox', { name: 'Text' }), 'Shipped a Go service.')
  await user.click(main().getByRole('button', { name: 'Add document' }))

  expect(await screen.findByRole('status')).toHaveTextContent(
    'JobPilot didn’t answer. Check your connection and try again.',
  )
  expect(main().getByRole('textbox', { name: 'Text' })).toHaveValue('Shipped a Go service.')
})

// ------------------------------------------------------------------ uploading

const fileInput = () => main().getByLabelText('Upload a file (optional)')

test('an uploaded .md file fills the text, and the title from its name', async () => {
  fakeApi(SESSION)
  const { user } = renderApp('/app/experience/new')
  await screen.findByRole('textbox', { name: 'Title' })

  await user.upload(
    fileInput(),
    new File(['## Skills\n- Go'], 'noa-resume.md', { type: 'text/markdown' }),
  )

  await waitFor(() =>
    expect(main().getByRole('textbox', { name: 'Text' })).toHaveValue('## Skills\n- Go'),
  )
  expect(main().getByRole('textbox', { name: 'Title' })).toHaveValue('noa-resume')
  expect(screen.getByRole('status')).toHaveTextContent(
    'Read “noa-resume.md” into the text box. Check it, then add it.',
  )
})

test.each([
  [
    'a PDF',
    new File(['%PDF-1.7'], 'resume.pdf', { type: 'application/pdf' }),
    'Choose a .txt or .md file. For a PDF or a Word file, copy its text and paste it below.',
  ],
  [
    'a binary file named .txt',
    new File([new Uint8Array([0x25, 0x50, 0x00, 0x01, 0xff])], 'resume.txt'),
    'That file isn’t plain text. Save it as .txt or .md, or paste its text below.',
  ],
  [
    'a file over 100 KB',
    new File(['a'.repeat(100_001)], 'huge.txt', { type: 'text/plain' }),
    'That file is over 100 KB. Upload a shorter one, or paste the part you need.',
  ],
])('uploading %s is refused with a reason', async (_, file, message) => {
  fakeApi(SESSION)
  renderApp('/app/experience/new')
  await screen.findByRole('textbox', { name: 'Title' })

  // Not user.upload, which drops files the input doesn't accept: a browser's
  // file picker can be told to show "All files".
  fireEvent.change(fileInput(), { target: { files: [file] } })

  await waitFor(() =>
    expect(fileInput()).toHaveAccessibleDescription(expect.stringContaining(message)),
  )
  expect(main().getByRole('textbox', { name: 'Text' })).toHaveValue('')
})

// ------------------------------------------------------------------ a document

test('replacing a document starts from its current version', async () => {
  const replaced: ExperienceDocument = {
    ...RESUME,
    title: 'Resume, 2027',
    updatedAt: '2026-12-14T12:00:00Z',
    lineCount: 1,
    lineStatus: { pending: 1, embedded: 0, failed: 0 },
    lines: [line(104, 0, 'Skills', 'Go and Rust')],
  }
  let current = RESUME
  const api = fakeApi({
    ...SESSION,
    'GET /api/experience/documents/7': () => ok({ document: current }),
    'PUT /api/experience/documents/7': () => {
      current = replaced
      return ok({ document: replaced })
    },
  })
  const { user } = renderApp('/app/experience/7')

  await user.click(await screen.findByRole('link', { name: 'Replace with a new version' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: 'Replace “Resume, backend roles”' }),
  ).toBeVisible()
  const title = main().getByRole('textbox', { name: 'Title' })
  expect(title).toHaveValue(RESUME.title)
  expect(main().getByRole('radio', { name: 'Resume' })).toBeChecked()
  const text = main().getByRole('textbox', { name: 'Text' })
  expect(text).toHaveValue(RESUME.text)

  await user.clear(title)
  await user.type(title, 'Resume, 2027')
  await user.clear(text)
  await user.type(text, '## Skills{enter}- Go and Rust')
  await user.click(main().getByRole('button', { name: 'Replace document' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Resume, 2027' })).toBeVisible()
  expect(api.calls).toContainEqual({
    method: 'PUT',
    path: '/api/experience/documents/7',
    body: { title: 'Resume, 2027', kind: 'resume', text: '## Skills\n- Go and Rust' },
  })
  expect(screen.getByRole('status')).toHaveTextContent('Replaced.')
  expect(main().getByText('Resume, added 3 December 2026, replaced 14 December 2026')).toBeVisible()
  expect(main().getByRole('listitem')).toHaveTextContent('Go and Rust')
})

test('deleting asks first, offers a way out, then removes the document', async () => {
  const api = fakeApi({
    ...SESSION,
    'GET /api/experience/documents/7': ok({ document: RESUME }),
    'DELETE /api/experience/documents/7': { status: 204 },
  })
  const { user } = renderApp('/app/experience/7')

  await user.click(await screen.findByRole('button', { name: 'Delete' }))
  const dialog = within(screen.getByRole('dialog', { name: 'Delete “Resume, backend roles”?' }))
  expect(dialog.getByText('Its 3 lines go with it. You can’t undo this.')).toBeVisible()
  expect(dialog.getByRole('button', { name: 'Keep it' })).toHaveFocus()

  await user.click(dialog.getByRole('button', { name: 'Keep it' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(api.calls.filter((c) => c.method === 'DELETE')).toEqual([])

  await user.click(main().getByRole('button', { name: 'Delete' }))
  await user.click(screen.getByRole('button', { name: 'Delete document' }))

  expect(await screen.findByRole('heading', { level: 1, name: 'Experience' })).toBeVisible()
  expect(api.calls).toContainEqual({
    method: 'DELETE',
    path: '/api/experience/documents/7',
    body: undefined,
  })
  await waitFor(() =>
    expect(screen.getByRole('status')).toHaveTextContent('Deleted “Resume, backend roles”.'),
  )
})

test('a document that doesn’t exist, or isn’t yours, is not found', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents/99': apiError(404, 'not_found', 'No such document.'),
  })
  const { user } = renderApp('/app/experience/99')

  expect(await screen.findByRole('heading', { level: 1, name: 'Document not found' })).toBeVisible()
  await user.click(main().getByRole('link', { name: 'All experience' }))
  expect(window.location.pathname).toBe('/app/experience')
})

// ------------------------------------------------------------------ processing

const REASON = 'The local model isn’t running. Start it, then try again.'

/** The resume with its lines in the given statuses, in order. */
function resumeWith(...statuses: ExperienceLine['status'][]): ExperienceDocument {
  const count = (status: string) => statuses.filter((s) => s === status).length
  return {
    ...RESUME,
    lineStatus: {
      pending: count('pending'),
      embedded: count('embedded'),
      failed: count('failed'),
    },
    lines: RESUME.lines.map((l, i) => ({
      ...l,
      status: statuses[i],
      ...(statuses[i] === 'failed' && { failure: REASON }),
    })),
  }
}

const WAITING = resumeWith('pending', 'pending', 'pending')
const PARTLY = resumeWith('embedded', 'embedded', 'pending')
const DONE = resumeWith('embedded', 'embedded', 'embedded')
const FAILED = resumeWith('embedded', 'failed', 'failed')

afterEach(() => {
  vi.useRealTimers()
})

/** Puts the page's refresh timer under the test's control. */
const holdTimers = () => vi.useFakeTimers({ shouldAdvanceTime: true })

/** Lets the time until the page's next refresh pass at once. */
const nextRefresh = () => act(() => vi.advanceTimersByTimeAsync(REFRESH_MS))

test('a document’s page follows its lines until they are processed, and says when they are', async () => {
  holdTimers()
  let current = WAITING
  const api = fakeApi({
    ...SESSION,
    'GET /api/experience/documents/7': () => ok({ document: current }),
  })
  renderApp('/app/experience/7')
  expect(await screen.findByText(/3 lines, all waiting to be processed\./)).toBeVisible()

  current = PARTLY
  await nextRefresh()
  expect(main().getByText(/3 lines: 2 processed, 1 waiting to be processed\./)).toBeVisible()
  // The count on the way isn't announced, only the outcome.
  expect(screen.getByRole('status')).toBeEmptyDOMElement()

  current = DONE
  await nextRefresh()
  expect(main().getByText(/3 lines, all processed\./)).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    '“Resume, backend roles”: all 3 lines are processed.',
  )
  expect(main().queryByText('waiting to be processed')).not.toBeInTheDocument()

  // Nothing is waiting any more, so the page stops asking.
  const asked = api.calls.length
  await nextRefresh()
  await nextRefresh()
  expect(api.calls).toHaveLength(asked)
})

test('a page opened after processing has nothing to announce', async () => {
  fakeApi({ ...SESSION, 'GET /api/experience/documents/7': ok({ document: DONE }) })
  renderApp('/app/experience/7')

  expect(await screen.findByText(/3 lines, all processed\./)).toBeVisible()
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})

test('failed lines say why, and can be processed again', async () => {
  holdTimers()
  let current = WAITING
  const api = fakeApi({
    ...SESSION,
    'GET /api/experience/documents/7': () => ok({ document: current }),
    'POST /api/experience/documents/7/retry': () => {
      current = resumeWith('embedded', 'pending', 'pending')
      return ok({ document: current })
    },
  })
  const { user } = renderApp('/app/experience/7')
  await screen.findByText(/all waiting to be processed/)
  current = FAILED
  await nextRefresh()

  expect(main().getByText(/3 lines: 1 processed, 2 couldn’t be processed\./)).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent(
    '“Resume, backend roles”: 2 of 3 lines couldn’t be processed.',
  )
  // The reason once, not once per line; and each failed line says so in words.
  expect(main().getByText(REASON)).toBeVisible()
  expect(
    main()
      .getAllByRole('listitem')
      .map((li) => li.textContent),
  ).toEqual([
    'Cut checkout API latency from 900 ms to 180 ms.',
    'Led a team of 4 engineers.Couldn’t be processed',
    'Go, PostgreSQLCouldn’t be processed',
  ])

  await user.click(main().getByRole('button', { name: 'Process again: Resume, backend roles' }))

  const progress = await screen.findByText(/3 lines: 1 processed, 2 waiting to be processed\./)
  // The button is gone, so focus moves to the sentence that took its place.
  await waitFor(() => expect(progress).toHaveFocus())
  expect(main().queryByRole('button', { name: /Process again/ })).not.toBeInTheDocument()
  expect(main().queryByText(REASON)).not.toBeInTheDocument()
  expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(1)

  current = DONE
  await nextRefresh()
  expect(screen.getByRole('status')).toHaveTextContent('all 3 lines are processed.')
})

test('when “Process again” doesn’t get through, the page says so and keeps the button', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents/7': ok({ document: FAILED }),
    'POST /api/experience/documents/7/retry': apiError(500, 'internal', 'Something went wrong.'),
  })
  const { user } = renderApp('/app/experience/7')

  await user.click(await screen.findByRole('button', { name: /Process again/ }))

  expect(await main().findByRole('alert')).toHaveTextContent(
    'JobPilot didn’t answer. Check your connection and try again.',
  )
  expect(main().getByRole('button', { name: /Process again/ })).toHaveFocus()
})

test('a refresh that fails keeps the page and tries again', async () => {
  holdTimers()
  let answer: () => Reply = () => ok({ document: WAITING })
  fakeApi({ ...SESSION, 'GET /api/experience/documents/7': () => answer() })
  renderApp('/app/experience/7')
  await screen.findByText(/all waiting to be processed/)

  answer = () => apiError(503, 'internal', 'Down.')
  await nextRefresh()
  expect(main().getByText(/3 lines, all waiting to be processed\./)).toBeVisible()

  answer = () => ok({ document: DONE })
  await nextRefresh()
  expect(main().getByText(/3 lines, all processed\./)).toBeVisible()
})

test('a session that ends while lines are processed is sent back through login', async () => {
  holdTimers()
  let answer: () => Reply = () => ok({ document: WAITING })
  fakeApi({ ...SESSION, 'GET /api/experience/documents/7': () => answer() })
  renderApp('/app/experience/7')
  await screen.findByText(/all waiting to be processed/)

  answer = () => apiError(401, 'not_signed_in', 'You’re not logged in.')
  await nextRefresh()

  expect(main().getByRole('link', { name: 'Log in again' })).toBeVisible()
})

test('the list follows every document, and can process failed lines again', async () => {
  holdTimers()
  let documents = [PROJECT, summary(FAILED)]
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents': () => ok({ documents }),
    'POST /api/experience/documents/7/retry': () => {
      documents = [documents[0], summary(PARTLY)]
      return ok({ document: PARTLY })
    },
  })
  const { user } = renderApp('/app/experience')
  const list = within(await screen.findByRole('region', { name: 'Your documents' }))
  expect(list.getAllByRole('listitem')[1]).toHaveTextContent(
    '3 lines: 1 processed, 2 couldn’t be processed.',
  )

  documents = [{ ...PROJECT, lineStatus: { pending: 0, embedded: 1, failed: 0 } }, documents[1]]
  await nextRefresh()
  expect(list.getAllByRole('listitem')[0]).toHaveTextContent('1 line, processed.')
  // The page's own status; the search below it has another.
  expect(screen.getAllByRole('status')[0]).toHaveTextContent(
    '“Pantry Planner”: its line is processed.',
  )

  await user.click(list.getByRole('button', { name: 'Process again: Resume, backend roles' }))
  expect(await list.findByText('3 lines: 2 processed, 1 waiting to be processed.')).toHaveFocus()

  documents = [documents[0], summary(DONE)]
  await nextRefresh()
  expect(screen.getAllByRole('status')[0]).toHaveTextContent(
    '“Resume, backend roles”: all 3 lines are processed.',
  )
})

test('the Experience pages never say “chunk”', async () => {
  fakeApi({
    ...SESSION,
    'GET /api/experience/documents': ok({ documents: [summary(RESUME)] }),
    'GET /api/experience/documents/7': ok({ document: RESUME }),
  })
  for (const url of [
    '/app/experience',
    '/app/experience/new',
    '/app/experience/7',
    '/app/experience/7/replace',
  ]) {
    const { unmount } = renderApp(url)
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument())
    expect(document.body.textContent).not.toMatch(/chunk/i)
    unmount()
  }
})
