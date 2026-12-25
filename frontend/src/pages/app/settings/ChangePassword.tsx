import { useState, type ChangeEvent } from 'react'
import { api } from '../../../api'
import { Button } from '../../../components/Button'
import Form from '../../../components/Form'
import TextField from '../../../components/TextField'
import { passwordError, PASSWORD_MIN_LENGTH } from '../../auth/validation'
import FormFeedback from './FormFeedback'
import { useFormFeedback } from './useFormFeedback'

type Field = 'currentPassword' | 'newPassword'
const FIELDS = ['currentPassword', 'newPassword'] as const

const DONE = 'Password changed. Every other device you were logged in on is now logged out.'

/** Where the API puts a problem with one field, by its error code. */
const FIELD_CODES: Record<string, Field> = {
  wrong_password: 'currentPassword',
  password_too_short: 'newPassword',
  password_too_long: 'newPassword',
}

const check = (field: Field, value: string) =>
  field === 'currentPassword'
    ? value
      ? undefined
      : 'Enter your current password.'
    : passwordError(value, 'signup')

/**
 * Change the password: the current one, and a new one that meets the signup
 * minimum. The API logs out every other session and keeps this one.
 */
export default function ChangePassword() {
  const feedback = useFormFeedback(FIELDS)
  const [done, setDone] = useState(false)

  async function submit(form: HTMLFormElement) {
    if (feedback.pending) return
    const data = new FormData(form)
    const currentPassword = String(data.get('currentPassword'))
    const newPassword = String(data.get('newPassword'))
    const found = {
      currentPassword: check('currentPassword', currentPassword),
      newPassword: check('newPassword', newPassword),
    }
    setDone(false)
    if (found.currentPassword || found.newPassword) return feedback.report(found, form)

    feedback.clear()
    feedback.setPending(true)
    try {
      await api('/account/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })
      feedback.setPending(false)
      form.reset()
      setDone(true)
    } catch (error) {
      feedback.fail(error, form, FIELD_CODES)
    }
  }

  function change(event: ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget.name as Field
    feedback.typed(field, (value) => check(field, value), event.currentTarget.value)
    setDone(false)
  }

  return (
    <>
      <p className="mt-4">
        You’ll need your current password. Changing it logs you out everywhere else, and keeps you
        logged in here.
      </p>
      <Form aria-label="Change password" onSubmit={submit} className="mt-6">
        <TextField
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          required
          error={feedback.errors.currentPassword}
          onChange={change}
        />
        <TextField
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          required
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={feedback.errors.newPassword}
          onChange={change}
        />
        <div>
          <Button type="submit" aria-disabled={feedback.pending || undefined}>
            {feedback.pending ? 'Changing…' : 'Change password'}
          </Button>
        </div>
      </Form>
      <FormFeedback problem={feedback.problem} announced={feedback.announced}>
        {done && <p className="mt-6">{DONE}</p>}
      </FormFeedback>
    </>
  )
}
