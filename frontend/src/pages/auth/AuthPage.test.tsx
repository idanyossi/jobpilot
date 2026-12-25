import { screen, within } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { apiError, fakeApi, signedInAs } from '../../test/fake-api'
import { renderApp } from '../../test/render-app'

const EMAIL = 'tal@example.com'
const PASSWORD = 'long-enough-test'
const ENDPOINT = { '/signup': '/api/auth/signup', '/login': '/api/auth/login' } as const

async function open(url: string) {
  const path = url.split('?')[0] as '/signup' | '/login'
  const name = path === '/signup' ? 'Sign up' : 'Log in'
  const app = renderApp(url)
  const form = within(await screen.findByRole('form', { name }))
  return {
    ...app,
    name,
    endpoint: ENDPOINT[path],
    email: form.getByRole('textbox', { name: 'Email' }),
    // A password input has no role, so find it by its label.
    password: form.getByLabelText('Password'),
    submit: form.getByRole('button', { name }),
    status: screen.getByRole('status'),
  }
}

/** Waits for the app's Experience page, where a successful login lands. */
const landedInApp = () => screen.findByRole('heading', { level: 1, name: 'Experience' })

test.each([
  ['/signup', 'email', 'new-password', 'At least 8 characters.'],
  ['/login', 'username', 'current-password', ''],
] as const)(
  '%s has labelled fields with their types and autocomplete',
  async (url, user, pass, hint) => {
    fakeApi()
    const { email, password } = await open(url)

    expect(email).toHaveAttribute('type', 'email')
    expect(email).toHaveAttribute('autocomplete', user)
    expect(email).toBeRequired()
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(email).toHaveAccessibleDescription('')
    expect(password).toHaveAttribute('type', 'password')
    expect(password).toHaveAttribute('autocomplete', pass)
    expect(password).toBeRequired()
    expect(password).toHaveAccessibleDescription(hint)
  },
)

test.each([
  ['/signup', 'Log in', '/login'],
  ['/login', 'Sign up', '/signup'],
])('%s links to the other form, keeping where to go next', async (url, label, to) => {
  fakeApi()
  await open(`${url}?next=%2Fapp%2Fsettings`)

  const main = within(screen.getByRole('main'))
  expect(main.getByRole('link', { name: label })).toHaveAttribute(
    'href',
    `${to}?next=%2Fapp%2Fsettings`,
  )
})

test('the login page says password reset isn’t available yet', async () => {
  fakeApi()
  await open('/login')

  expect(screen.getByRole('main')).toHaveTextContent('Password reset isn’t available yet.')
})

test.each([
  ['/signup', 'Enter a password.', 'At least 8 characters. Enter a password.'],
  ['/login', 'Enter your password.', 'Enter your password.'],
] as const)(
  '%s: an empty submit says what is missing, at each field, and sends nothing',
  async (url, missing, description) => {
    const api = fakeApi()
    const { user, email, password, submit, status, endpoint } = await open(url)

    await user.click(submit)

    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(email).toHaveAccessibleDescription('Enter your email address.')
    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription(description)
    // Focus goes to the first field to fix, and the errors are announced.
    expect(email).toHaveFocus()
    expect(status).toHaveTextContent(`Enter your email address. ${missing}`)
    expect(api.calls.filter((call) => call.path === endpoint)).toEqual([])
  },
)

test.each(['name', 'name@', 'name@example', '@example.com', 'a b@example.com'])(
  'a malformed email (%s) says what an address looks like',
  async (value) => {
    fakeApi()
    const { user, email, password, submit, status } = await open('/signup')

    await user.type(email, value)
    await user.type(password, PASSWORD)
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
    fakeApi({ 'POST /api/auth/signup': signedInAs(EMAIL) })
    const { user, email, password, submit, status } = await open('/signup')

    await user.type(email, EMAIL)
    await user.type(password, '1234567')
    await user.click(submit)

    expect(password).toHaveAttribute('aria-invalid', 'true')
    expect(password).toHaveAccessibleDescription(`At least 8 characters. ${short}`)
    expect(password).toHaveFocus()
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(status).toHaveTextContent(short)

    await user.type(password, '8')
    await user.click(submit)

    await landedInApp()
  })

  test('login has no minimum: the API decides', async () => {
    const api = fakeApi({ 'POST /api/auth/login': signedInAs(EMAIL) })
    const { user, email, password, submit } = await open('/login')

    await user.type(email, EMAIL)
    await user.type(password, 'abc')
    await user.click(submit)

    await landedInApp()
    expect(api.calls).toContainEqual({
      method: 'POST',
      path: '/api/auth/login',
      body: { email: EMAIL, password: 'abc' },
    })
  })
})

test('typing clears an error once the value is right, and never adds one', async () => {
  fakeApi()
  const { user, email, password, submit, status } = await open('/signup')

  await user.type(email, 'name')
  expect(email).not.toHaveAttribute('aria-invalid')
  await user.type(password, PASSWORD)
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
  fakeApi()
  const { user, submit, status } = await open('/login')

  await user.click(submit)
  const first = status.firstElementChild
  await user.click(submit)

  expect(status.firstElementChild).not.toBe(first)
  expect(status).toHaveTextContent('Enter your email address.')
})

test.each(['/signup', '/login'] as const)(
  '%s: a valid submit sends the email and password and lands in the app',
  async (url) => {
    const api = fakeApi({ [`POST ${ENDPOINT[url]}`]: signedInAs(EMAIL) })
    const { user, email, password } = await open(url)

    await user.type(email, `  ${EMAIL} `)
    await user.type(password, `${PASSWORD}{Enter}`)

    await landedInApp()
    expect(window.location.pathname).toBe('/app/experience')
    expect(api.calls).toContainEqual({
      method: 'POST',
      path: ENDPOINT[url],
      body: { email: EMAIL, password: PASSWORD },
    })
    // The header now belongs to the app.
    expect(
      within(screen.getByRole('banner')).getByRole('button', { name: 'Log out' }),
    ).toBeVisible()
    // Nothing about the account is kept in the browser: the cookie is the API's.
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  },
)

test('after login, the reader goes back to the app page they asked for', async () => {
  fakeApi({ 'POST /api/auth/login': signedInAs(EMAIL) })
  const { user, email, password } = await open('/login?next=%2Fapp%2Fsettings')

  await user.type(email, EMAIL)
  await user.type(password, `${PASSWORD}{Enter}`)

  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible()
  expect(window.location.pathname).toBe('/app/settings')
})

test.each([
  '//evil.example/app',
  'https://evil.example/app',
  '/privacy',
  '/app\\..\\evil',
  '/apple',
])('a next address outside the app (%s) lands on the Experience page instead', async (next) => {
  fakeApi({ 'POST /api/auth/login': signedInAs(EMAIL) })
  const { user, email, password } = await open(`/login?next=${encodeURIComponent(next)}`)

  await user.type(email, EMAIL)
  await user.type(password, `${PASSWORD}{Enter}`)

  await landedInApp()
  expect(window.location.origin + window.location.pathname).toBe(
    `${window.location.origin}/app/experience`,
  )
})

describe('what the API refuses is said in the status, and the reader stays', () => {
  test.each([
    [
      '/login',
      apiError(401, 'invalid_credentials', 'That email and password don’t match an account.'),
      'That email and password don’t match an account.',
    ],
    [
      '/signup',
      apiError(
        403,
        'signup_closed',
        'Accounts aren’t open yet. For now, only invited emails can sign up.',
      ),
      'Accounts aren’t open yet. For now, only invited emails can sign up.',
    ],
    [
      '/signup',
      apiError(409, 'signup_refused', 'We couldn’t sign you up with these details.'),
      'We couldn’t sign you up with these details.',
    ],
    [
      '/login',
      apiError(429, 'too_many_attempts', 'Too many attempts. Try again in a few minutes.'),
      'Too many attempts. Try again in a few minutes.',
    ],
    [
      '/signup',
      // From something in front of the API, with no JSON body of ours.
      { status: 429 },
      'Too many attempts. Try again in a few minutes.',
    ],
    ['/login', { status: 502 }, 'JobPilot didn’t answer. Check your connection and try again.'],
  ] as const)('%s: %j', async (url, reply, message) => {
    fakeApi({ [`POST ${ENDPOINT[url]}`]: reply })
    const { user, email, password, status } = await open(url)

    await user.type(email, EMAIL)
    await user.type(password, `${PASSWORD}{Enter}`)

    expect(await within(status).findByText(message)).toBeVisible()
    expect(window.location.pathname).toBe(url)
    // Not a field's fault, so no field is marked.
    expect(email).not.toHaveAttribute('aria-invalid')
    expect(password).not.toHaveAttribute('aria-invalid')
  })

  test('a network failure says JobPilot didn’t answer', async () => {
    fakeApi({
      'POST /api/auth/login': () => {
        throw new TypeError('Failed to fetch')
      },
    })
    const { user, email, password, status } = await open('/login')

    await user.type(email, EMAIL)
    await user.type(password, `${PASSWORD}{Enter}`)

    expect(await within(status).findByText(/JobPilot didn’t answer/)).toBeVisible()
  })

  test('a field the API rejects is marked at that field', async () => {
    fakeApi({
      'POST /api/auth/signup': apiError(
        400,
        'invalid_email',
        'Enter an email address like name@example.com.',
      ),
    })
    const { user, email, password, status } = await open('/signup')

    await user.type(email, 'tal@example.c')
    await user.type(password, `${PASSWORD}{Enter}`)

    await vi.waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'))
    expect(email).toHaveAccessibleDescription('Enter an email address like name@example.com.')
    expect(email).toHaveFocus()
    expect(status).toHaveTextContent('Enter an email address like name@example.com.')
  })

  test('typing again clears the message', async () => {
    fakeApi({ 'POST /api/auth/login': apiError(401, 'invalid_credentials', 'No match.') })
    const { user, email, password, status } = await open('/login')

    await user.type(email, EMAIL)
    await user.type(password, `${PASSWORD}{Enter}`)
    await within(status).findByText('No match.')

    await user.type(password, 'x')
    expect(status).toBeEmptyDOMElement()
  })
})

test('while the request runs, the button says so and a second submit sends nothing', async () => {
  let answer: (reply: Response) => void = () => {}
  const fetch = vi.fn((input: RequestInfo | URL) =>
    String(input) === '/api/auth/session'
      ? Promise.resolve(Response.json({ user: null }))
      : new Promise<Response>((resolve) => (answer = resolve)),
  )
  vi.stubGlobal('fetch', fetch)
  const { user, email, password, submit } = await open('/login')

  await user.type(email, EMAIL)
  await user.type(password, `${PASSWORD}{Enter}`)
  expect(submit).toHaveTextContent('Logging in…')
  expect(submit).toHaveAttribute('aria-disabled', 'true')
  await user.click(submit)
  expect(fetch.mock.calls.filter(([input]) => input === '/api/auth/login')).toHaveLength(1)

  answer(Response.json({ user: { email: EMAIL } }))
  await landedInApp()
})

test.each(['/signup', '/login'])(
  '%s, when already logged in, goes straight to the app',
  async (url) => {
    fakeApi({ 'GET /api/auth/session': signedInAs(EMAIL) })

    renderApp(url)

    await landedInApp()
  },
)

test.each(['/signup', '/login'] as const)('%s works with the keyboard alone', async (url) => {
  fakeApi({ [`POST ${ENDPOINT[url]}`]: signedInAs(EMAIL) })
  const { user, email, password, submit } = await open(url)

  // Start at the top of the form's content: past the intro (and its link).
  email.focus()
  await user.keyboard(EMAIL)
  await user.tab()
  expect(password).toHaveFocus()
  await user.keyboard(PASSWORD)
  await user.tab()
  expect(submit).toHaveFocus()
  await user.keyboard(' ')

  await landedInApp()
})
