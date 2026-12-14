import { useState, type ChangeEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { api, ApiError } from '../../api'
import { Button } from '../../components/Button'
import Container from '../../components/Container'
import Form, { FormStatus } from '../../components/Form'
import Page from '../../components/Page'
import { PenAlert, PenArrow, PenStroke } from '../../components/PenMarks'
import TextField from '../../components/TextField'
import TextLink from '../../components/TextLink'
import { nextPath, useSession, type SessionResponse } from '../../session/session'
import { CONTACT_EMAIL } from '../legal/legal'
import { emailError, passwordError, PASSWORD_MIN_LENGTH, type Mode } from './validation'

const COPY = {
  signup: {
    heading: 'Sign up',
    pending: 'Signing up…',
    endpoint: '/auth/signup',
    // Password managers save the email as the new account's name.
    emailAutoComplete: 'email',
    passwordAutoComplete: 'new-password',
    passwordHint: `At least ${PASSWORD_MIN_LENGTH} characters.`,
    note: 'invited emails only, for now',
    switchText: 'Have an account?',
    switchLabel: 'Log in',
    switchTo: '/login',
  },
  login: {
    heading: 'Log in',
    pending: 'Logging in…',
    endpoint: '/auth/login',
    // `username` is what password managers fill on a sign-in form.
    emailAutoComplete: 'username',
    passwordAutoComplete: 'current-password',
    passwordHint: undefined,
    note: 'welcome back',
    switchText: 'New to JobPilot?',
    switchLabel: 'Sign up',
    switchTo: '/signup',
  },
}

/** Said when the API can't be reached or fails on its side. */
const UNREACHABLE = 'JobPilot didn’t answer. Check your connection and try again.'

/** Where the API puts a problem with one field, by its error code. */
const FIELD_CODES: Record<string, Field> = {
  invalid_email: 'email',
  password_too_short: 'password',
  password_too_long: 'password',
}

type Field = 'email' | 'password'
type Errors = Partial<Record<Field, string>>

/**
 * What the last submit found, until the reader types again: errors at the
 * fields (announced in the status), or one problem with the whole form, said
 * in the status area itself.
 */
type Result = { attempt: number } & ({ errors: string[] } | { problem: string })

/**
 * The signup and login pages: one form, so the two match. A valid submit goes
 * to the API; success lands in the app, at the page the reader first asked
 * for (`?next=`), or at the Experience page.
 */
export default function AuthPage({ mode }: { mode: Mode }) {
  const copy = COPY[mode]
  const { session, signedIn } = useSession()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [errors, setErrors] = useState<Errors>({})
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)

  const check = (field: Field, value: string) =>
    field === 'email' ? emailError(value) : passwordError(value, mode)

  function report(found: Errors, form: HTMLFormElement) {
    setErrors(found)
    const messages = [found.email, found.password].filter((message) => message !== undefined)
    setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, errors: messages }))
    // Go to the first field to fix: a screen reader then reads its error.
    const first = found.email ? 'email' : found.password ? 'password' : undefined
    if (first) form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }

  async function submit(form: HTMLFormElement) {
    // One request at a time; the button stays focusable and says it's busy.
    if (pending) return
    const data = new FormData(form)
    const email = String(data.get('email'))
    const password = String(data.get('password'))
    const found: Errors = { email: check('email', email), password: check('password', password) }
    if (found.email || found.password) return report(found, form)

    setErrors({})
    setResult(undefined)
    setPending(true)
    try {
      const { user } = await api<SessionResponse>(copy.endpoint, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      })
      signedIn(user)
      navigate(nextPath(search), { replace: true })
    } catch (error) {
      setPending(false)
      const field = error instanceof ApiError ? FIELD_CODES[error.code ?? ''] : undefined
      if (field) return report({ [field]: (error as ApiError).message }, form)
      const problem = error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE
      setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, problem }))
    }
  }

  // Typing never raises a new error, only updates or clears one already shown.
  function change(event: ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget.name as Field
    const { value } = event.currentTarget
    setErrors((shown) => (shown[field] ? { ...shown, [field]: check(field, value) } : shown))
    setResult((last) => last && { attempt: last.attempt, errors: [] })
  }

  // Already signed in (and not just now, by this form): straight to the app.
  if (session.status === 'signed-in' && !pending) {
    return <Navigate to={nextPath(search)} replace />
  }

  return (
    <Page title={`${copy.heading} – JobPilot`}>
      <Container className="py-16">
        <div className="max-w-note">
          {/* As wide as its words, so the pen stroke underlines just them. */}
          <h1 className="w-fit">
            {copy.heading}
            <PenStroke className="h-3 w-full" />
          </h1>
          {mode === 'signup' ? (
            <p className="mt-6">
              Accounts aren’t open to everyone yet: for now, only invited emails can sign up.
            </p>
          ) : (
            <p className="mt-6">
              Password reset isn’t available yet. If you can’t log in, write to{' '}
              <a href={`mailto:${CONTACT_EMAIL}`} className="break-all">
                {CONTACT_EMAIL}
              </a>
              .
            </p>
          )}
          <Form aria-label={copy.heading} onSubmit={submit} className="mt-8">
            <TextField
              label="Email"
              name="email"
              type="email"
              autoComplete={copy.emailAutoComplete}
              spellCheck={false}
              required
              error={errors.email}
              onChange={change}
            />
            <TextField
              label="Password"
              name="password"
              type="password"
              autoComplete={copy.passwordAutoComplete}
              required
              hint={copy.passwordHint}
              error={errors.password}
              onChange={change}
            />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button type="submit" aria-disabled={pending || undefined}>
                {pending ? copy.pending : copy.heading}
              </Button>
              {/* Decorative: a margin note pointing back at the button. */}
              <p
                aria-hidden="true"
                className="flex -rotate-2 items-center gap-2 font-serif text-experience text-pen italic"
              >
                <PenArrow className="h-4 w-12 shrink-0 -scale-x-100 rtl:scale-x-100" />
                {copy.note}
              </p>
            </div>
          </Form>
          <FormStatus>
            {/* A problem with the whole form, such as a wrong password: a
                reviewer's note, like the field errors. */}
            {result && 'problem' in result && (
              <p
                key={result.attempt}
                className="mt-6 flex -rotate-1 items-start gap-2 font-serif text-experience text-error italic"
              >
                <PenAlert className="mt-1 size-6 shrink-0" draw />
                <span>{result.problem}</span>
              </p>
            )}
            {/* The field errors are shown at their fields; this only announces
                them. The key makes a repeated submit announce them again. */}
            {result && 'errors' in result && result.errors.length > 0 && (
              <p key={result.attempt} className="sr-only">
                {result.errors.join(' ')}
              </p>
            )}
          </FormStatus>
          <p className="mt-8">
            {copy.switchText}{' '}
            <TextLink to={{ pathname: copy.switchTo, search }}>{copy.switchLabel}</TextLink>
          </p>
        </div>
      </Container>
    </Page>
  )
}
