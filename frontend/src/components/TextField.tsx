import { useId, type ComponentProps, type ReactNode } from 'react'
import { PenAlert } from './PenMarks'

type FieldProps = {
  /** The visible label. Every field has one. */
  label: string
  /** What the field accepts, said before the reader types. */
  hint?: string
  /** What is wrong and how to fix it. Marks the field invalid. */
  error?: string
}

type Props = Omit<ComponentProps<'input'>, 'id'> & FieldProps
type AreaProps = Omit<ComponentProps<'textarea'>, 'id'> & FieldProps

/* A native control on Sheet with a Rule border, wrong or not. The file:
   classes style a file input's "Choose file" button and touch nothing else. */
const control =
  'w-full rounded-sm border border-rule bg-sheet px-3 text-body text-ink file:my-2 file:me-3 file:cursor-pointer file:rounded-sm file:border file:border-rule file:bg-paper file:px-3 file:text-small file:font-bold file:text-ink'

/**
 * A labelled text input with an optional hint and error. The hint and the error
 * are the input's accessible description; the error also sets `aria-invalid`.
 * Every other prop goes to the
 * `<input>`: pass the right `type`, `name` and `autoComplete`. 48 px tall.
 */
export default function TextField({ label, hint, error, className = '', ...props }: Props) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(aria) => <input {...props} {...aria} className={`${control} min-h-12`} />}
    </Field>
  )
}

/** TextField for many lines of text: a `<textarea>`, which the reader can resize. */
export function TextAreaField({ label, hint, error, className = '', ...props }: AreaProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(aria) => <textarea {...props} {...aria} className={`${control} min-h-32 py-2`} />}
    </Field>
  )
}

type ControlAria = {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
}

/** The label, hint and error around one control, tied to it by id. */
function Field({
  label,
  hint,
  error,
  className,
  children,
}: FieldProps & { className: string; children: (aria: ControlAria) => ReactNode }) {
  const id = useId()
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined

  return (
    <div className={`grid gap-1 ${className}`}>
      <label htmlFor={id} className="text-small font-bold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-caption text-graphite">
          {hint}
        </p>
      )}
      {children({
        id,
        'aria-describedby': [hintId, errorId].filter(Boolean).join(' ') || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  )
}

/** A reviewer's note in red pen, a little off the straight, under a field. */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p className="mt-1 flex -rotate-1 items-start gap-2 font-serif text-experience text-error italic">
      <PenAlert className="mt-1 size-6 shrink-0" draw />
      <span id={id}>{children}</span>
    </p>
  )
}
