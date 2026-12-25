import { useId, useRef, useState, type ReactNode } from 'react'
import { ApiError } from '../api'
import { Button } from './Button'
import TextButton from './TextButton'

/** Said when the API can't be reached or fails on its side. */
const UNREACHABLE = 'JobPilot didn’t answer. Check your connection and try again.'

type Props = {
  /** What the dialog asks, such as `Delete “Resume”?` */
  question: string
  /** What goes with it, shown under the question. */
  children: ReactNode
  /** The button that confirms, and what it says while it works. */
  confirm: string
  confirming: string
  /** Asks the API to delete. A 404 counts as done: it is already gone. */
  remove: () => Promise<unknown>
  /** Runs once it is gone: leave the page. */
  onDeleted: () => void
}

/**
 * "Delete" and its confirmation, a native modal `<dialog>`: it traps focus,
 * closes on Escape, and gives focus back to "Delete" when it closes. Focus
 * starts on "Keep it", so Enter can't delete by accident. A failed request is
 * said inside the dialog, and the reader can try again.
 */
export default function ConfirmDelete({
  question,
  children,
  confirm,
  confirming,
  remove,
  onDeleted,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const heading = useId()
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState<{ attempt: number; message: string }>()

  async function run() {
    if (pending) return
    setPending(true)
    setProblem(undefined)
    try {
      await remove()
    } catch (error) {
      setPending(false)
      // Already gone (deleted in another tab, say): the list is the right place.
      if (!(error instanceof ApiError && error.status === 404)) {
        const message =
          error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE
        setProblem((last) => ({ attempt: (last?.attempt ?? 0) + 1, message }))
        return
      }
    }
    dialog.current?.close()
    onDeleted()
  }

  return (
    <>
      <TextButton
        onClick={() => {
          dialog.current?.showModal()
          keep.current?.focus()
        }}
      >
        Delete
      </TextButton>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        onClose={() => setProblem(undefined)}
        className="m-auto w-[calc(100%-var(--spacing-8))] max-w-lead rounded-md border border-rule bg-sheet p-6 text-ink shadow-sheet backdrop:bg-ink/40"
      >
        <h2 id={heading} className="text-h3 wrap-anywhere">
          {question}
        </h2>
        <p className="mt-4">{children}</p>
        <div role="status" className="not-empty:mt-4">
          {problem && <p key={problem.attempt}>{problem.message}</p>}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button onClick={run} aria-disabled={pending || undefined}>
            {pending ? confirming : confirm}
          </Button>
          <TextButton ref={keep} onClick={() => dialog.current?.close()}>
            Keep it
          </TextButton>
        </div>
      </dialog>
    </>
  )
}
