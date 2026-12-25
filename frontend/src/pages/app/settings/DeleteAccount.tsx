import { useId, useRef, type ChangeEvent } from 'react'
import { api } from '../../../api'
import { Button } from '../../../components/Button'
import Form from '../../../components/Form'
import TextButton from '../../../components/TextButton'
import TextField from '../../../components/TextField'
import { useSession } from '../../../session/session'
import FormFeedback from './FormFeedback'
import { useFormFeedback } from './useFormFeedback'

/** What the reader types to confirm. Compared without regard to case or outer spaces. */
export const CONFIRMATION = 'delete my account'

type Field = 'confirmation' | 'password'
const FIELDS = ['confirmation', 'password'] as const
const FIELD_CODES: Record<string, Field> = { wrong_password: 'password' }

const check = (field: Field, value: string) => {
  if (field === 'confirmation') {
    return value.trim().toLowerCase() === CONFIRMATION
      ? undefined
      : `Type “${CONFIRMATION}” exactly, to confirm.`
  }
  return value ? undefined : 'Enter your password.'
}

/**
 * "Delete account" and its confirmation, a native modal `<dialog>` like the
 * one that deletes an Experience document: it traps focus, closes on Escape,
 * and gives focus back to its button. Deleting needs the typed phrase and the
 * password. On success the app signs out and lands on the home page, which
 * says the account is gone (see AccountDeletedNotice).
 */
export default function DeleteAccount() {
  const dialog = useRef<HTMLDialogElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const heading = useId()
  const { deleted } = useSession()
  const feedback = useFormFeedback(FIELDS)

  async function submit(form: HTMLFormElement) {
    if (feedback.pending) return
    const data = new FormData(form)
    const confirmation = String(data.get('confirmation'))
    const password = String(data.get('password'))
    const found = {
      confirmation: check('confirmation', confirmation),
      password: check('password', password),
    }
    if (found.confirmation || found.password) return feedback.report(found, form)

    feedback.clear()
    feedback.setPending(true)
    try {
      await api('/account/delete', { method: 'POST', body: JSON.stringify({ password }) })
      dialog.current?.close()
      // The app's guard now takes the reader home, with the news.
      deleted()
    } catch (error) {
      feedback.fail(error, form, FIELD_CODES)
    }
  }

  function change(event: ChangeEvent<HTMLInputElement>) {
    const field = event.currentTarget.name as Field
    feedback.typed(field, (value) => check(field, value), event.currentTarget.value)
  }

  return (
    <>
      <p className="mt-4">
        This deletes your account and everything in it: your email and password, every experience
        document with its lines and their search data, every job posting, and every session. It
        can’t be undone.
      </p>
      <div className="mt-2">
        <TextButton
          onClick={() => {
            dialog.current?.showModal()
            // The safe choice has focus, so Enter can't delete by accident.
            keep.current?.focus()
          }}
        >
          Delete account
        </TextButton>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClose={() => {
          feedback.clear()
          feedback.setPending(false)
          dialog.current?.querySelector('form')?.reset()
        }}
        className="m-auto w-[calc(100%-var(--spacing-8))] max-w-lead rounded-md border border-rule bg-sheet p-6 text-ink shadow-sheet backdrop:bg-ink/40"
      >
        <h2 id={heading} className="text-h3">
          Delete your account?
        </h2>
        <p className="mt-4">
          Everything you gave JobPilot goes with it, and you’ll be logged out. You can’t undo this.
        </p>
        <Form aria-labelledby={heading} onSubmit={submit} className="mt-6">
          <TextField
            label={`Type “${CONFIRMATION}” to confirm`}
            name="confirmation"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            error={feedback.errors.confirmation}
            onChange={change}
          />
          <TextField
            label="Your password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            error={feedback.errors.password}
            onChange={change}
          />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Button type="submit" aria-disabled={feedback.pending || undefined}>
              {feedback.pending ? 'Deleting…' : 'Delete my account'}
            </Button>
            <TextButton ref={keep} onClick={() => dialog.current?.close()}>
              Keep my account
            </TextButton>
          </div>
        </Form>
        <FormFeedback problem={feedback.problem} announced={feedback.announced} />
      </dialog>
    </>
  )
}
