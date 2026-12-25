import { useId, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../../api'
import { Button, ButtonLink } from '../../../components/Button'
import Surface from '../../../components/Surface'
import TextButton from '../../../components/TextButton'
import TextLink from '../../../components/TextLink'
import AppPage from '../AppPage'
import type { ListNotice } from '../ExperiencePage'
import {
  deleteDocument,
  documentPath,
  type ExperienceDocument,
  type ExperienceLine,
  type LineStatus,
} from './experienceApi'
import LoadProblem from './LoadProblem'
import Progress, { ProcessingNews } from './Progress'
import { isNotFound, useLoad } from './useLoad'
import { documentDates, UNREACHABLE } from './wording'

/** What the add and replace form says here after saving (see DocumentFormPage). */
export type DocumentNotice = { saved?: 'added' | 'replaced' }

/** The link above every Experience document page, back to the list. */
export const BackToList = () => (
  <TextLink variant="standalone" to="/app/experience" className="mb-6 text-small">
    <span aria-hidden="true">←</span> All experience
  </TextLink>
)

/**
 * One Experience document: when it was added, its lines under their
 * headings and where they are in processing, and the ways to replace or
 * delete it.
 */
export default function DocumentPage() {
  const { id = '' } = useParams()
  const [load, retry, update] = useLoad<{ document: ExperienceDocument }>(documentPath(id), {
    refreshWhile: ({ document }) => document.lineStatus.pending > 0,
  })
  const saved = (useLocation().state as DocumentNotice | null)?.saved

  if (load.status === 'failed' && isNotFound(load.error)) return <DocumentNotFound />

  const doc = load.status === 'loaded' ? load.data.document : undefined
  const reasons = new Set(doc?.lines.flatMap((line) => line.failure ?? []))
  return (
    <AppPage heading={doc?.title ?? 'Experience document'} before={<BackToList />}>
      {doc && <p className="mt-4 text-small text-graphite">{documentDates(doc)}</p>}

      <div role="status" aria-atomic="false" className="has-[p:not(.sr-only)]:mt-6">
        {load.status === 'loading' && <p>Loading the document…</p>}
        {doc && saved && (
          <p>
            {saved === 'added'
              ? 'Added. Check the lines JobPilot found, below.'
              : 'Replaced. The old lines are gone; check the new ones, below.'}
          </p>
        )}
        <ProcessingNews docs={doc ? [doc] : []} />
      </div>

      {load.status === 'failed' && <LoadProblem error={load.error} retry={retry} />}

      {doc && (
        <>
          <Progress
            doc={doc}
            reasons={[...reasons]}
            onRetried={(document) => update({ document })}
            className="mt-6 max-w-prose"
          >
            {' '}
            Processing turns each line into something JobPilot can search. Search itself arrives in
            a coming update.
          </Progress>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <ButtonLink to={`/app/experience/${doc.id}/replace`}>
              Replace with a new version
            </ButtonLink>
            <DeleteDocument doc={doc} />
          </div>
          <LinesSheet lines={doc.lines} />
        </>
      )}
    </AppPage>
  )
}

/** The document doesn't exist, or belongs to someone else: the API says the same. */
export function DocumentNotFound() {
  return (
    <AppPage heading="Document not found" before={<BackToList />}>
      <p className="mt-6 max-w-prose">
        There’s no such experience document. It may have been deleted, or the address may be
        mistyped.
      </p>
    </AppPage>
  )
}

/** Lines in a row that share a heading. */
type Group = { section: string; lines: ExperienceLine[] }

function groupBySection(lines: ExperienceLine[]): Group[] {
  const groups: Group[] = []
  for (const line of lines) {
    const last = groups.at(-1)
    if (last && last.section === line.section) last.lines.push(line)
    else groups.push({ section: line.section, lines: [line] })
  }
  return groups
}

/** What each mark on the sheet means, in the order the legend shows them. */
const LEGEND: [LineStatus, string][] = [
  ['embedded', 'processed'],
  ['pending', 'waiting to be processed'],
  ['failed', 'couldn’t be processed'],
]

/**
 * The document's lines on a sheet, under their headings, as JobPilot will
 * cite them. Each line carries a mark for where it is in processing; the
 * legend says what the marks mean. The marks are decorative: the sentence
 * above the sheet gives the counts, and a failed line says so in words.
 */
function LinesSheet({ lines }: { lines: ExperienceLine[] }) {
  const heading = useId()
  return (
    <Surface as="section" aria-labelledby={heading} className="mt-12 max-w-prose">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={heading} className="font-sans text-small font-bold">
          Lines JobPilot found
        </h2>
        <div
          aria-hidden="true"
          className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-graphite"
        >
          {LEGEND.filter(([status]) => lines.some((line) => line.status === status)).map(
            ([status, meaning]) => (
              <span key={status} className="flex items-center gap-2">
                <StatusMark status={status} /> {meaning}
              </span>
            ),
          )}
        </div>
      </div>
      {groupBySection(lines).map((group) => (
        <div key={group.lines[0].id} className="mt-6">
          {group.section && (
            <h3 className="font-sans text-small font-bold wrap-anywhere">{group.section}</h3>
          )}
          <ol className="mt-2 space-y-2 font-serif text-experience">
            {group.lines.map((line) => (
              <li key={line.id} className="flex gap-3">
                <span className="flex h-[1lh] shrink-0 items-center">
                  <StatusMark status={line.status} />
                </span>
                <div className="min-w-0 wrap-anywhere">
                  {line.text}
                  {line.status === 'failed' && (
                    <p className="font-sans text-caption text-graphite">Couldn’t be processed</p>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </Surface>
  )
}

/**
 * A small pen mark: a dashed circle for a line that is waiting, a tick for
 * one that is processed, an exclamation mark for one that failed.
 */
function StatusMark({ status }: { status: LineStatus }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-3 ${status === 'failed' ? 'text-ink' : 'text-graphite'}`}
    >
      {status === 'pending' && <circle cx="6" cy="6" r="4.5" strokeDasharray="2.5 1.8" />}
      {status === 'embedded' && <path d="M1.5 6.5l3 3 6-7" />}
      {status === 'failed' && <path d="M6 1.5v5.5M6 10.4v.1" strokeWidth="2" />}
    </svg>
  )
}

/**
 * "Delete" and its confirmation, a native modal `<dialog>`: it traps focus,
 * closes on Escape, and gives focus back to "Delete" when it closes.
 */
function DeleteDocument({ doc }: { doc: ExperienceDocument }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const heading = useId()
  const [pending, setPending] = useState(false)
  const [problem, setProblem] = useState<{ attempt: number; message: string }>()

  async function confirm() {
    if (pending) return
    setPending(true)
    setProblem(undefined)
    try {
      await deleteDocument(doc.id)
      dialog.current?.close()
      navigate('/app/experience', { state: { deleted: doc.title } satisfies ListNotice })
    } catch (error) {
      setPending(false)
      // Already gone (deleted in another tab, say): the list is the right place.
      if (error instanceof ApiError && error.status === 404) {
        dialog.current?.close()
        navigate('/app/experience', { state: { deleted: doc.title } satisfies ListNotice })
        return
      }
      const message = error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE
      setProblem((last) => ({ attempt: (last?.attempt ?? 0) + 1, message }))
    }
  }

  const lines = doc.lineCount === 1 ? 'Its line goes' : `Its ${doc.lineCount} lines go`
  return (
    <>
      <TextButton
        onClick={() => {
          dialog.current?.showModal()
          // The safe choice has focus, so Enter can't delete by accident.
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
          Delete “{doc.title}”?
        </h2>
        <p className="mt-4">{lines} with it. You can’t undo this.</p>
        <div role="status" className="not-empty:mt-4">
          {problem && <p key={problem.attempt}>{problem.message}</p>}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button onClick={confirm} aria-disabled={pending || undefined}>
            {pending ? 'Deleting…' : 'Delete document'}
          </Button>
          <TextButton ref={keep} onClick={() => dialog.current?.close()}>
            Keep it
          </TextButton>
        </div>
      </dialog>
    </>
  )
}
