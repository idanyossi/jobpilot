import { useState } from 'react'
import { ApiError } from '../../../api'

/** Said when the API can't be reached or fails on its side. */
export const UNREACHABLE = 'JobPilot didn’t answer. Check your connection and try again.'

/**
 * What the last submit found, until the reader types again: errors at the
 * fields (announced in the status), or one problem with the whole form, said
 * in the status area itself.
 */
type Result = { attempt: number } & ({ errors: string[] } | { problem: string })

/**
 * The state the Settings forms share, so both behave like the login form:
 * an error sits at its field, focus goes to the first field to fix, and a
 * status region announces what happened. `order` is the fields, top first.
 */
export function useFormFeedback<Field extends string>(order: readonly Field[]) {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)

  /** Shows errors at their fields, announces them, and focuses the first. */
  function report(found: Partial<Record<Field, string>>, form: HTMLFormElement) {
    setErrors(found)
    const messages = order.map((field) => found[field]).filter((m) => m !== undefined)
    setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, errors: messages }))
    const first = order.find((field) => found[field])
    if (first) form.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus()
  }

  /** What an API failure means to the reader: a field's error, or a problem with the form. */
  function fail(error: unknown, form: HTMLFormElement, fieldFor: Record<string, Field>) {
    setPending(false)
    const field = error instanceof ApiError ? fieldFor[error.code ?? ''] : undefined
    if (field)
      return report(
        { [field]: (error as ApiError).message } as Partial<Record<Field, string>>,
        form,
      )
    const problem =
      error instanceof ApiError && (error.status < 500 || error.code === 'provider_unavailable')
        ? error.message
        : UNREACHABLE
    setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, problem }))
  }

  /** Typing updates or clears an error already shown; it never raises a new one. */
  function typed(field: Field, check: (value: string) => string | undefined, value: string) {
    setErrors((shown) => (shown[field] ? { ...shown, [field]: check(value) } : shown))
    setResult((last) => last && { attempt: last.attempt, errors: [] })
  }

  function clear() {
    setErrors({})
    setResult(undefined)
  }

  return {
    errors,
    pending,
    setPending,
    report,
    fail,
    typed,
    clear,
    /** Rendered inside FormStatus. */
    problem: result && 'problem' in result ? result : undefined,
    announced: result && 'errors' in result && result.errors.length > 0 ? result : undefined,
  }
}
