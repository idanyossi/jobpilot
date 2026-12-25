import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ApiError } from '../../../api'
import TextButton from '../../../components/TextButton'
import { retryDocument, type DocumentSummary, type ExperienceDocument } from './experienceApi'
import { linesProgress, settledNews, UNREACHABLE } from './wording'

type Props = {
  doc: DocumentSummary
  /** Why lines failed, in the API's words, when the page knows. */
  reasons?: string[]
  /** Gets the document as it is after "Process again". */
  onRetried: (doc: ExperienceDocument) => void
  className?: string
  /** Follows the progress sentence. */
  children?: ReactNode
}

/**
 * Where a document's lines are in processing, in words, and, when some
 * failed, why and a way to process them again.
 */
export default function Progress({ doc, reasons = [], onRetried, className, children }: Props) {
  const sentence = useRef<HTMLParagraphElement>(null)
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState<string>()

  async function retry() {
    if (pending) return
    setPending(true)
    setProblem(undefined)
    try {
      const { document } = await retryDocument(doc.id)
      // The button goes away with the failures, so focus moves to the
      // sentence, which now says the lines are waiting.
      flushSync(() => {
        setPending(false)
        onRetried(document)
      })
      sentence.current?.focus()
    } catch (error) {
      setPending(false)
      setProblem(error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE)
    }
  }

  return (
    <div className={className}>
      <p ref={sentence} tabIndex={-1}>
        {linesProgress(doc)}
        {children}
      </p>
      {doc.lineStatus.failed > 0 && (
        <>
          {reasons.map((reason) => (
            <p key={reason} className="mt-4">
              {reason}
            </p>
          ))}
          <TextButton
            onClick={retry}
            aria-disabled={pending || undefined}
            aria-label={pending ? undefined : `Process again: ${doc.title}`}
          >
            {pending ? 'Sending…' : 'Process again'}
          </TextButton>
          {problem && <p role="alert">{problem}</p>}
        </>
      )}
    </div>
  )
}

/**
 * Says, to screen readers, when a document the page showed as waiting is
 * done. Goes in a `role="status"` region that stays mounted. Only the outcome
 * is announced: the count on the way there changes too often to read out.
 */
export function ProcessingNews({ docs }: { docs: DocumentSummary[] }) {
  const [seenWaiting, setSeenWaiting] = useState<ReadonlySet<number>>(new Set())
  const newlyWaiting = docs.filter((doc) => doc.lineStatus.pending > 0 && !seenWaiting.has(doc.id))
  if (newlyWaiting.length > 0) {
    setSeenWaiting(new Set([...seenWaiting, ...newlyWaiting.map((doc) => doc.id)]))
  }
  return docs
    .filter((doc) => seenWaiting.has(doc.id) && doc.lineStatus.pending === 0)
    .map((doc) => (
      <p key={doc.id} className="sr-only">
        {settledNews(doc)}
      </p>
    ))
}
