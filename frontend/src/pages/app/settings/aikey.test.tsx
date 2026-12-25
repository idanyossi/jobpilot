import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { apiError, fakeApi, signedInAs } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'

// The AI key section of Settings, against a fake API. Keys here are made up.

const SESSION = { 'GET /api/auth/session': signedInAs('noa@example.com') }
const KEY = '/api/account/ai-key'
const SAVED = { configured: true, provider: 'openai', hint: '…WXYZ' }
const MADE_UP = 'demo-key-0123456789-WXYZ'

const section = () => within(screen.getByRole('region', { name: 'Your AI key' }))

test('without a key, the section asks for one', async () => {
  fakeApi(SESSION)
  renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Your AI key' }))
  const field = form.getByLabelText('OpenAI API key')
  expect(field).toHaveAttribute('type', 'password')
  expect(field).toHaveAttribute('autocomplete', 'off')
  expect(section().queryByRole('button', { name: 'Remove key' })).toBeNull()
})

test('saving sends the key once and then shows only its hint', async () => {
  const api = fakeApi({ ...SESSION, [`PUT ${KEY}`]: { status: 200, body: SAVED } })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Your AI key' }))

  await user.type(form.getByLabelText('OpenAI API key'), MADE_UP)
  await user.click(form.getByRole('button', { name: 'Save key' }))

  await waitFor(() => expect(section().getByRole('status')).toHaveTextContent('Key saved'))
  expect(api.calls).toContainEqual({
    method: 'PUT',
    path: KEY,
    body: { provider: 'openai', key: MADE_UP },
  })
  expect(section().getByText('OpenAI key saved, ending …WXYZ')).toBeVisible()
  // The key is nowhere on the page, in storage or in the address.
  expect(document.body.textContent).not.toContain(MADE_UP)
  expect(screen.queryByLabelText('OpenAI API key')).toBeNull()
  expect(JSON.stringify({ ...localStorage })).not.toContain(MADE_UP)
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(MADE_UP)
  expect(window.location.href).not.toContain(MADE_UP)
  // Focus goes to what replaced the form.
  await waitFor(() => expect(section().getByText(/key saved, ending/)).toHaveFocus())
})

test('an empty field is refused without calling the API', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Your AI key' }))
  await user.click(form.getByRole('button', { name: 'Save key' }))
  const field = form.getByLabelText('OpenAI API key')
  expect(field).toHaveFocus()
  expect(field).toHaveAccessibleDescription(/Paste your OpenAI API key\./)
  expect(api.calls.filter((c) => c.method === 'PUT')).toEqual([])
})

test('a key OpenAI refuses is said at its field, and stays to be fixed', async () => {
  fakeApi({
    ...SESSION,
    [`PUT ${KEY}`]: apiError(422, 'key_rejected', 'OpenAI didn’t accept this key.'),
  })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Your AI key' }))
  await user.type(form.getByLabelText('OpenAI API key'), MADE_UP)
  await user.click(form.getByRole('button', { name: 'Save key' }))

  const field = await form.findByLabelText('OpenAI API key')
  await waitFor(() => expect(field).toBeInvalid())
  expect(field).toHaveAccessibleDescription(/OpenAI didn’t accept this key\./)
  expect(field).toHaveFocus()
})

test('an OpenAI that cannot be reached does not say the key is wrong', async () => {
  fakeApi({
    ...SESSION,
    [`PUT ${KEY}`]: apiError(502, 'provider_unavailable', 'We couldn’t reach OpenAI to check it.'),
  })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Your AI key' }))
  await user.type(form.getByLabelText('OpenAI API key'), MADE_UP)
  await user.click(form.getByRole('button', { name: 'Save key' }))

  await waitFor(() =>
    expect(section().getByRole('status')).toHaveTextContent('We couldn’t reach OpenAI'),
  )
  expect(form.getByLabelText('OpenAI API key')).not.toBeInvalid()
})

test('a saved key shows its hint, and can be replaced or kept', async () => {
  const api = fakeApi({
    ...SESSION,
    [`GET ${KEY}`]: { status: 200, body: SAVED },
    [`PUT ${KEY}`]: { status: 200, body: { ...SAVED, hint: '…LMNO' } },
  })
  const { user } = renderApp('/app/settings')
  await screen.findByRole('region', { name: 'Your AI key' })
  expect(await section().findByText('OpenAI key saved, ending …WXYZ')).toBeVisible()
  expect(screen.queryByRole('form', { name: 'Your AI key' })).toBeNull()

  await user.click(section().getByRole('button', { name: 'Replace key' }))
  const field = section().getByLabelText('New OpenAI API key')
  expect(field).toHaveFocus()
  await user.click(section().getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('form', { name: 'Your AI key' })).toBeNull()

  await user.click(section().getByRole('button', { name: 'Replace key' }))
  await user.type(section().getByLabelText('New OpenAI API key'), 'demo-key-9876543210-LMNO')
  await user.click(section().getByRole('button', { name: 'Save key' }))
  expect(await section().findByText('OpenAI key saved, ending …LMNO')).toBeVisible()
  expect(api.calls.filter((c) => c.method === 'PUT')).toHaveLength(1)
})

test('a failed replacement leaves the old key shown', async () => {
  fakeApi({
    ...SESSION,
    [`GET ${KEY}`]: { status: 200, body: SAVED },
    [`PUT ${KEY}`]: apiError(422, 'key_rejected', 'OpenAI didn’t accept this key.'),
  })
  const { user } = renderApp('/app/settings')
  await screen.findByRole('region', { name: 'Your AI key' })
  await section().findByText('OpenAI key saved, ending …WXYZ')
  await user.click(section().getByRole('button', { name: 'Replace key' }))
  await user.type(section().getByLabelText('New OpenAI API key'), MADE_UP)
  await user.click(section().getByRole('button', { name: 'Save key' }))
  await waitFor(() => expect(section().getByLabelText('New OpenAI API key')).toBeInvalid())
  expect(section().getByText('OpenAI key saved, ending …WXYZ')).toBeVisible()
})

test('removing the key says so and brings the form back', async () => {
  const api = fakeApi({
    ...SESSION,
    [`GET ${KEY}`]: { status: 200, body: SAVED },
    [`DELETE ${KEY}`]: { status: 204 },
  })
  const { user } = renderApp('/app/settings')
  await screen.findByRole('region', { name: 'Your AI key' })
  await section().findByText('OpenAI key saved, ending …WXYZ')
  await user.click(section().getByRole('button', { name: 'Remove key' }))

  await waitFor(() => expect(section().getByRole('status')).toHaveTextContent('Key removed'))
  expect(api.calls).toContainEqual({ method: 'DELETE', path: KEY, body: undefined })
  expect(section().queryByText(/key saved, ending/)).toBeNull()
  await waitFor(() => expect(section().getByLabelText('OpenAI API key')).toHaveFocus())
})
