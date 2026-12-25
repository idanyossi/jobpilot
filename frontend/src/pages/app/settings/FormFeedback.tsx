import type { ReactNode } from 'react'
import { FormStatus } from '../../../components/Form'
import { PenAlert } from '../../../components/PenMarks'

type Props = {
  problem?: { attempt: number; problem: string }
  announced?: { attempt: number; errors: string[] }
  /** What a success says, shown as plain text. */
  children?: ReactNode
}

/**
 * The status area under a Settings form. The field errors are shown at their
 * fields; this only announces them. A problem with the whole form is a
 * reviewer's note, like a field error. The key makes a repeat announce again.
 */
export default function FormFeedback({ problem, announced, children }: Props) {
  return (
    <FormStatus>
      {problem && (
        <p
          key={problem.attempt}
          className="mt-6 flex -rotate-1 items-start gap-2 font-serif text-experience text-error italic"
        >
          <PenAlert className="mt-1 size-6 shrink-0" draw />
          <span>{problem.problem}</span>
        </p>
      )}
      {announced && (
        <p key={announced.attempt} className="sr-only">
          {announced.errors.join(' ')}
        </p>
      )}
      {children}
    </FormStatus>
  )
}
