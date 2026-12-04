import { screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { renderApp } from '../../test/render-app'

const ACCEPTED = 'Accounts open soon. Nothing was sent or saved.'

function open(url: '/signup' | '/login') {
  const name = url === '/signup' ? 'Sign up' : 'Log in'
  const app = renderApp(url)
  const form = within(screen.getByRole('form', { name }))
  return {
    ...app,
    name,
    email: form.getByRole('textbox', { name: 'Email' }),
    // A password input has no role, so find it by its label.
    password: form.getByLabelText('Password'),
    submit: form.getByRole('button', { name }),
    status: screen.getByRole('status'),
  }
}

/** Spies on every way the page could send something. */
function watchNetwork() {
  const fetch = vi.fn()
  const sendBeacon = vi.fn()
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { sendBeacon }))
  const xhr = vi.spyOn(XMLHttpRequest.prototype, 'send')
  return () => {
    expect(fetch).not.toHaveBeenCalled()
    expect(sendBeacon).not.toHaveBeenCalled()
    expect(xhr).not.toHaveBeenCalled()
  }
}

test.each([
  ['/signup', 'email', 'new-password', 'At least 8 characters.'],
  ['/login', 'username', 'current-password', ''],
] as const)('%s has labelled fields with their types and autocomplete', (url, user, pass, hint) => {
  const { email, password } = open(url)

  expect(email).toHaveAttribute('type', 'email')
  expect(email).toHaveAttribute('autocomplete', user)
  expect(email).toBeRequired()
  expect(email).not.toHaveAttribute('aria-invalid')
  expect(email).toHaveAccessibleDescription('')
  expect(password).toHaveAttribute('type', 'password')
  expect(password).toHaveAttribute('autocomplete', pass)
  expect(password).toBeRequired()
  expect(password).toHaveAccessibleDescription(hint)
})

test.each([
  ['/signup', 'Log in', '/login'],
  ['/login', 'Sign up', '/signup'],
] as const)('%s links to the other form', (url, label, to) => {
  open(url)

  const main = within(screen.getByRole('main'))
  expect(main.getByRole('link', { name: label })).toHaveAttribute('href', to)
})

test.each([
  ['/signup', 'Enter a password.', 'At least 8 characters. Enter a password.'],
  ['/login', 'Enter your password.', 'Enter your password.'],
] as const)(
  '%s: an empty submit says what is missing, at each field',
  async (url, missing, description) => {
    const { user, email, password, submit, status } = open(url)

    await user.click(submit)

    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter your email address.')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription(description)
    // Focus goes to the first field to fix, and the errors are announced.
    expect(email).toHaveFocus()
    expect(status).toHaveTextContent(`Enter your email address. ${missing}`)
    expect(screen.queryByText(ACCEPTED)).not.toBeInTheDocument()
  },
)

test.each(['name', 'name@', 'name@example', '@example.com', 'a b@example.com'])(
  'a malformed email (%s) says what an address looks like',
  async (value) => {
    const { user, email, password, submit, status } = open('/signup')

    await user.type(email, value)
    await user.type(password, 'long-enough-test')
    await user.click(submit)

    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter an email address like name@example.com.')
    expect(email).toHaveFocus()
    expect(password).not.toHaveAttribute('aria-invalid')
    expect(status).toHaveTextContent('Enter an email address like name@example.com.')
  },
)

describe('password length', () => {
  const short = 'Use at least 8 characters.'

  test('signup needs 8 characters', async () => {
    const { user, email, password, submit, status } = open('/signup')

    await user.type(email, 'tal@example.com')
    await user.type(password, '1234567')
    await user.click(submit)

    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription(`At least 8 characters. ${short}`)
    expect(password).toHaveFocus()
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(status).toHaveTextContent(short)

    await user.type(password, '8')
    await user.click(submit)

    expect(password).not.toHaveAttribute('aria-invalid')
    expect(status).toHaveTextContent(ACCEPTED)
  })

  test('login has no minimum', async () => {
    const { user, email, password, submit, status } = open('/login')

    await user.type(email, 'tal@example.com')
    await user.type(password, 'abc')
    await user.click(submit)

    expect(password).not.toHaveAttribute('aria-invalid')
    expect(status).toHaveTextContent(ACCEPTED)
  })
})

test('typing clears an error once the value is right, and never adds one', async () => {
  const { user, email, password, submit, status } = open('/signup')

  await user.type(email, 'name')
  expect(email).not.toHaveAttribute('aria-invalid')
  await user.type(password, 'long-enough-test')
  await user.clear(email)
  await user.click(submit)
  expect(email).toHaveAccessibleDescription('Enter your email address.')

  await user.type(email, 'name@')
  expect(email).toHaveAccessibleDescription('Enter an email address like name@example.com.')
  // The announcement doesn't repeat while the reader types.
  expect(status).toBeEmptyDOMElement()

  await user.type(email, 'example.com')
  expect(email).not.toHaveAttribute('aria-invalid')
  expect(email).toHaveAccessibleDescription('')
})

test('submitting the same mistake again announces it again', async () => {
  const { user, submit, status } = open('/login')

  await user.click(submit)
  const first = status.firstElementChild
  await user.click(submit)

  expect(status.firstElementChild).not.toBe(first)
  expect(status).toHaveTextContent('Enter your email address.')
})

test.each(['/signup', '/login'] as const)(
  '%s: a valid submit says accounts open soon and sends nothing',
  async (url) => {
    const expectNothingSent = watchNetwork()
    const { user, email, password, status } = open(url)
    expect(status).toBeEmptyDOMElement()

    await user.type(email, 'tal@example.com')
    await user.type(password, 'long-enough-test{Enter}')

    expect(status).toHaveTextContent(ACCEPTED)
    expect(window.location.pathname).toBe(url)
    expect(window.location.search).toBe('')
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
    expectNothingSent()

    await user.type(email, 'x')
    expect(status).toBeEmptyDOMElement()
  },
)

test.each(['/signup', '/login'] as const)('%s works with the keyboard alone', async (url) => {
  const { user, email, password, submit, status } = open(url)

  // Start at the top of the form's content.
  screen.getByRole('main').focus()
  await user.tab()
  expect(email).toHaveFocus()
  await user.keyboard('tal@example.com')
  await user.tab()
  expect(password).toHaveFocus()
  await user.keyboard('long-enough-test')
  await user.tab()
  expect(submit).toHaveFocus()
  await user.keyboard(' ')

  expect(status).toHaveTextContent(ACCEPTED)
})
