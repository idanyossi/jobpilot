import { useId, type ComponentProps } from 'react'
import { PenAlert } from './PenMarks'

type Props = Omit<ComponentProps<'input'>, 'id'> & {
  /** The visible label. Every field has one. */
  label: string
  /** What the field accepts, said before the reader types. */
  hint?: string
  /** What is wrong and how to fix it. Marks the field invalid. */
  error?: string
}

/* A native input on Sheet with a Rule border, 48 px tall, wrong or not. */
const input = 'min-h-12 w-full rounded-sm border border-rule bg-sheet px-3 text-body text-ink'

/**
 * A labelled text input with an optional hint and error. The hint and the error
 * are the input's accessible description; the error also sets `aria-invalid`.
 * Every other prop goes to the
 * `<input>`: pass the right `type`, `name` and `autoComplete`.
 */
export default function TextField({ label, hint, error, className = '', ...props }: Props) {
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
      <input
        {...props}
        id={id}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        aria-invalid={error ? true : undefined}
        className={input}
      />
      {error && (
        // A reviewer's note in red pen, a little off the straight.
        <p className="mt-1 flex -rotate-1 items-start gap-2 font-serif text-experience text-error italic">
          <PenAlert className="mt-1 size-6 shrink-0" draw />
          <span id={errorId}>{error}</span>
        </p>
      )}
    </div>
  )
}
