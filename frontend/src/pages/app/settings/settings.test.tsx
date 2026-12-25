import { screen, waitFor, within } from '@testing-library/react'
import { expect, test } from 'vitest'
import { apiError, fakeApi, signedInAs } from '../../../test/fake-api'
import { renderApp } from '../../../test/render-app'

// The Settings page, driven as a signed-in reader would, against a fake API.

const SESSION = { 'GET /api/auth/session': signedInAs('noa@example.com') }
const PASSWORD = '/api/account/password'
const DELETE = '/api/account/delete'

/** The status area of the Change password section. */
const passwordStatus = () =>
  within(screen.getByRole('region', { name: 'Change password' })).getByRole('status')

test('the page has a section for each setting, and delete comes last', async () => {
  fakeApi(SESSION)
  renderApp('/app/settings')
  const headings = await screen.findAllByRole('heading', { level: 2 })
  expect(headings.map((h) => h.textContent)).toEqual([
    'Change password',
    'Your AI key',
    'Delete account',
  ])
})

// ----------------------------------------------------------- change password

test('changing the password sends both passwords, then says what happened', async () => {
  const api = fakeApi({ ...SESSION, [`POST ${PASSWORD}`]: { status: 204 } })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Change password' }))

  await user.type(form.getByLabelText('Current password'), 'the old one')
  await user.type(form.getByLabelText('New password'), 'a better one')
  await user.click(form.getByRole('button', { name: 'Change password' }))

  await waitFor(() =>
    expect(passwordStatus()).toHaveTextContent(
      'Password changed. Every other device you were logged in on is now logged out.',
    ),
  )
  expect(api.calls).toContainEqual({
    method: 'POST',
    path: PASSWORD,
    body: { currentPassword: 'the old one', newPassword: 'a better one' },
  })
  // The form is empty again: no password is left on the page.
  expect(form.getByLabelText('Current password')).toHaveValue('')
  expect(form.getByLabelText('New password')).toHaveValue('')
})

test('an empty or too short password is refused at its field, without asking the API', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Change password' }))

  await user.click(form.getByRole('button', { name: 'Change password' }))
  const current = form.getByLabelText('Current password')
  expect(current).toHaveFocus()
  expect(current).toBeInvalid()
  expect(current).toHaveAccessibleDescription('Enter your current password.')
  expect(passwordStatus()).toHaveTextContent('Enter your current password. Enter a password.')

  await user.type(current, 'the old one')
  await user.type(form.getByLabelText('New password'), 'short')
  await user.click(form.getByRole('button', { name: 'Change password' }))
  expect(form.getByLabelText('New password')).toHaveFocus()
  expect(form.getByLabelText('New password')).toHaveAccessibleDescription(
    'At least 8 characters. Use at least 8 characters.',
  )
  expect(api.calls.filter((c) => c.method === 'POST')).toEqual([])
})

test('a wrong current password is said at its field and announced', async () => {
  fakeApi({
    ...SESSION,
    [`POST ${PASSWORD}`]: apiError(403, 'wrong_password', 'That isn’t your current password.'),
  })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Change password' }))

  await user.type(form.getByLabelText('Current password'), 'not it')
  await user.type(form.getByLabelText('New password'), 'a better one')
  await user.click(form.getByRole('button', { name: 'Change password' }))

  const current = await form.findByLabelText('Current password')
  await waitFor(() => expect(current).toHaveFocus())
  expect(current).toBeInvalid()
  expect(current).toHaveAccessibleDescription('That isn’t your current password.')
  expect(passwordStatus()).toHaveTextContent('That isn’t your current password.')
  expect(passwordStatus()).not.toHaveTextContent('Password changed')
})

test('a failure on the server’s side is said as a problem with the form', async () => {
  fakeApi({ ...SESSION, [`POST ${PASSWORD}`]: apiError(500, 'internal', 'Boom, a stack trace.') })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Change password' }))

  await user.type(form.getByLabelText('Current password'), 'the old one')
  await user.type(form.getByLabelText('New password'), 'a better one')
  await user.click(form.getByRole('button', { name: 'Change password' }))

  await waitFor(() =>
    expect(passwordStatus()).toHaveTextContent(
      'JobPilot didn’t answer. Check your connection and try again.',
    ),
  )
})

test('too many wrong passwords are said as a problem with the form, not at a field', async () => {
  fakeApi({
    ...SESSION,
    [`POST ${PASSWORD}`]: apiError(
      429,
      'too_many_attempts',
      'Too many attempts. Try again in a few minutes.',
    ),
  })
  const { user } = renderApp('/app/settings')
  const form = within(await screen.findByRole('form', { name: 'Change password' }))

  await user.type(form.getByLabelText('Current password'), 'the old one')
  await user.type(form.getByLabelText('New password'), 'a better one')
  await user.click(form.getByRole('button', { name: 'Change password' }))

  await waitFor(() =>
    expect(passwordStatus()).toHaveTextContent('Too many attempts. Try again in a few minutes.'),
  )
  expect(form.getByLabelText('Current password')).not.toHaveAttribute('aria-invalid')
})

// ------------------------------------------------------------ delete account

async function openDialog(user: ReturnType<typeof renderApp>['user']) {
  await user.click(await screen.findByRole('button', { name: 'Delete account' }))
  return within(screen.getByRole('dialog', { name: 'Delete your account?' }))
}

test('the confirmation starts on the safe choice, and keeping the account sends nothing', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/settings')
  const dialog = await openDialog(user)
  expect(dialog.getByRole('button', { name: 'Keep my account' })).toHaveFocus()

  await user.click(dialog.getByRole('button', { name: 'Keep my account' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(api.calls.filter((c) => c.method === 'POST')).toEqual([])
})

test('deleting needs the typed phrase and the password', async () => {
  const api = fakeApi(SESSION)
  const { user } = renderApp('/app/settings')
  const dialog = await openDialog(user)

  await user.click(dialog.getByRole('button', { name: 'Delete my account' }))
  const phrase = dialog.getByLabelText('Type “delete my account” to confirm')
  expect(phrase).toHaveFocus()
  expect(phrase).toBeInvalid()

  await user.type(phrase, 'delete my account')
  await user.click(dialog.getByRole('button', { name: 'Delete my account' }))
  expect(dialog.getByLabelText('Your password')).toHaveFocus()
  expect(dialog.getByLabelText('Your password')).toHaveAccessibleDescription('Enter your password.')
  expect(api.calls.filter((c) => c.method === 'POST')).toEqual([])
})

test('a wrong password keeps the account and is said at the password field', async () => {
  fakeApi({
    ...SESSION,
    [`POST ${DELETE}`]: apiError(403, 'wrong_password', 'That isn’t your current password.'),
  })
  const { user } = renderApp('/app/settings')
  const dialog = await openDialog(user)

  await user.type(dialog.getByLabelText(/Type “delete my account”/), 'Delete my account ')
  await user.type(dialog.getByLabelText('Your password'), 'not it')
  await user.click(dialog.getByRole('button', { name: 'Delete my account' }))

  const password = await dialog.findByLabelText('Your password')
  await waitFor(() => expect(password).toHaveFocus())
  expect(password).toHaveAccessibleDescription('That isn’t your current password.')
  expect(screen.getByRole('dialog')).toBeVisible()
  expect(screen.getByRole('main')).toBeInTheDocument()
})

test('too many wrong passwords keep the account and say so in the dialog', async () => {
  fakeApi({
    ...SESSION,
    [`POST ${DELETE}`]: apiError(
      429,
      'too_many_attempts',
      'Too many attempts. Try again in a few minutes.',
    ),
  })
  const { user } = renderApp('/app/settings')
  const dialog = await openDialog(user)

  await user.type(dialog.getByLabelText(/Type “delete my account”/), 'delete my account')
  await user.type(dialog.getByLabelText('Your password'), 'not it')
  await user.click(dialog.getByRole('button', { name: 'Delete my account' }))

  expect(await dialog.findByText('Too many attempts. Try again in a few minutes.')).toBeVisible()
  expect(screen.getByRole('dialog')).toBeVisible()
})

test('deleting the account lands on the home page, which says it is done', async () => {
  const api = fakeApi({ ...SESSION, [`POST ${DELETE}`]: { status: 204 } })
  const { user } = renderApp('/app/settings')
  const dialog = await openDialog(user)

  await user.type(dialog.getByLabelText(/Type “delete my account”/), 'delete my account')
  await user.type(dialog.getByLabelText('Your password'), 'my password')
  await user.click(dialog.getByRole('button', { name: 'Delete my account' }))

  expect(
    await screen.findByRole('heading', { level: 1, name: /Know why a job fits you/ }),
  ).toBeVisible()
  expect(api.calls).toContainEqual({
    method: 'POST',
    path: DELETE,
    body: { password: 'my password' },
  })
  expect(window.location.pathname).toBe('/')
  // In a status region that was already on the page, so it is announced.
  const notice = await screen.findByText(/^Your account is deleted\./)
  expect(notice.closest('[role="status"]')).not.toBeNull()
  // Said once: the message isn't kept in the history entry.
  expect(window.history.state?.usr ?? null).toBeNull()
})
