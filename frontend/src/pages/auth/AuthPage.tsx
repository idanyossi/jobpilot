import { useState, type ChangeEvent } from 'react'
import { Button } from '../../components/Button'
import Container from '../../components/Container'
import Form, { FormStatus } from '../../components/Form'
import Page from '../../components/Page'
import { PenArrow, PenStroke } from '../../components/PenMarks'
import TextField from '../../components/TextField'
import TextLink from '../../components/TextLink'
import { emailError, passwordError, PASSWORD_MIN_LENGTH, type Mode } from './validation'

const COPY = {
  signup: {
    heading: 'Sign up',
    // Password managers save the email as the new account's name.
    emailAutoComplete: 'email',
    passwordAutoComplete: 'new-password',
    passwordHint: `At least ${PASSWORD_MIN_LENGTH} characters.`,
    switchText: 'Have an account?',
    switchLabel: 'Log in',
    switchTo: '/login',
  },
  login: {
    heading: 'Log in',
    // `username` is what password managers fill on a sign-in form.
    emailAutoComplete: 'username',
    passwordAutoComplete: 'current-password',
    passwordHint: undefined,
    switchText: 'New to JobPilot?',
    switchLabel: 'Sign up',
    switchTo: '/signup',
  },
}

type Field = 'email' | 'password'
type Errors = Partial<Record<Field, string>>

/** What the last submit found, until the reader types again. */
type Result = { attempt: number } & ({ errors: string[] } | { accepted: true })

/**
 * The signup and login pages: one form, so the two match. Nothing is sent
 * anywhere until the auth API exists.
 */
export default function AuthPage({ mode }: { mode: Mode }) {
  const copy = COPY[mode]
  const [errors, setErrors] = useState<Errors>({})
  const [result, setResult] = useState<Result>()

  const check = (field: Field, value: string) =>
    field === 'email' ? emailError(value) : passwordError(value, mode)

  function submit(form: HTMLFormElement) {
    const data = new FormData(form)
    const found: Errors = {
      email: check('email', String(data.get('email'))),
      password: check('password', String(data.get('password'))),
    }
    setErrors(found)

    const messages = [found.email, found.password].filter((message) => message !== undefined)
    setResult((last) => {
      const attempt = (last?.attempt ?? 0) + 1
      return messages.length ? { attempt, errors: messages } : { attempt, accepted: true }
    })
    // Go to the first field to fix: a screen reader then reads its error.
    const first = found.email ? 'email' : found.password ? 'password' : undefined
    if (first) form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }

  // Typing never raises a new error, only updates or clears one already shown.
  function change(event: ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget.name as Field
    const { value } = event.currentTarget
    setErrors((shown) => (shown[field] ? { ...shown, [field]: check(field, value) } : shown))
    setResult((last) => last && { attempt: last.attempt, errors: [] })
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
          <p className="mt-6">Accounts open soon. Nothing you type here is sent or saved.</p>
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
              <Button type="submit">{copy.heading}</Button>
              {/* Decorative: the line under the heading says the same. The arrow
                  points back at the button. */}
              <p
                aria-hidden="true"
                className="flex -rotate-2 items-center gap-2 font-serif text-experience text-pen italic"
              >
                <PenArrow className="h-4 w-12 shrink-0 -scale-x-100 rtl:scale-x-100" />
                nothing leaves this page
              </p>
            </div>
          </Form>
          <FormStatus>
            {result && 'accepted' in result && (
              <p key={result.attempt} className="mt-6 rounded-sm border border-rule bg-sheet p-4">
                Accounts open soon. Nothing was sent or saved.
              </p>
            )}
            {/* The errors are shown at their fields; this only announces them.
                The key makes a repeated submit announce them again. */}
            {result && 'errors' in result && result.errors.length > 0 && (
              <p key={result.attempt} className="sr-only">
                {result.errors.join(' ')}
              </p>
            )}
          </FormStatus>
          <p className="mt-8">
            {copy.switchText} <TextLink to={copy.switchTo}>{copy.switchLabel}</TextLink>
          </p>
        </div>
      </Container>
    </Page>
  )
}
