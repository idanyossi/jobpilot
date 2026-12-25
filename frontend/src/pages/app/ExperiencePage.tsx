import { useId } from 'react'
import { useLocation } from 'react-router'
import { ButtonLink } from '../../components/Button'
import { PenArrow } from '../../components/PenMarks'
import TextLink from '../../components/TextLink'
import AppPage from './AppPage'
import { DOCUMENTS, type DocumentSummary } from './experience/experienceApi'
import LoadProblem from './experience/LoadProblem'
import Progress, { ProcessingNews } from './experience/Progress'
import SearchExperience from './experience/SearchExperience'
import { useLoad } from './experience/useLoad'
import { documentDates } from './experience/wording'

/** What a page that sent the reader here wants said (see DocumentPage). */
export type ListNotice = { deleted?: string }

/**
 * Where login lands: the reader's Experience documents, newest first, the way
 * to add one, and a search over their lines. Each document opens on its own page.
 */
export default function ExperiencePage() {
  const [load, retry, update] = useLoad<{ documents: DocumentSummary[] }>(DOCUMENTS, {
    refreshWhile: ({ documents }) => documents.some((doc) => doc.lineStatus.pending > 0),
  })
  const notice = (useLocation().state as ListNotice | null)?.deleted
  const listHeading = useId()
  const docs = load.status === 'loaded' ? load.data.documents : undefined

  return (
    <AppPage heading="Experience">
      <p className="mt-6 max-w-prose">
        Your resumes and project write-ups. JobPilot splits each one into lines, and every match
        reason it gives you will cite one of them.
      </p>

      {/* Kept mounted, so what appears in it is announced. */}
      <div role="status" aria-atomic="false" className="has-[p:not(.sr-only)]:mt-6">
        {load.status === 'loading' && <p>Loading your experience…</p>}
        {load.status === 'loaded' && notice && <p>Deleted “{notice}”.</p>}
        <ProcessingNews docs={docs ?? []} />
      </div>

      {load.status === 'failed' && <LoadProblem error={load.error} retry={retry} />}

      {docs && docs.length === 0 && <EmptyState />}

      {docs && docs.length > 0 && (
        <>
          <ButtonLink to="/app/experience/new" className="mt-8">
            Add an experience document
          </ButtonLink>
          <SearchExperience docs={docs} />
          <section aria-labelledby={listHeading} className="mt-12">
            <h2 id={listHeading}>Your documents</h2>
            <ul className="mt-6 max-w-prose border-t border-rule">
              {docs.map((doc) => (
                <li key={doc.id} className="grid gap-1 border-b border-rule py-4">
                  <TextLink
                    variant="standalone"
                    to={`/app/experience/${doc.id}`}
                    className="w-fit max-w-full text-body font-bold wrap-anywhere"
                  >
                    {doc.title}
                  </TextLink>
                  <p className="text-small text-graphite">{documentDates(doc)}</p>
                  <Progress
                    doc={doc}
                    onRetried={(retried) =>
                      update({ documents: docs.map((d) => (d.id === retried.id ? retried : d)) })
                    }
                    className="text-small text-graphite"
                  />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </AppPage>
  )
}

/** No documents yet: say what to add first, and how. */
function EmptyState() {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="mt-12 max-w-prose">
      <h2 id={heading}>No experience yet</h2>
      <p className="mt-4">
        Start with your resume. Paste its text, or upload it as a .txt or .md file. You’ll see the
        lines JobPilot found in it, and once they’re processed you can search them here.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ButtonLink to="/app/experience/new">Add your resume</ButtonLink>
        {/* Decorative: a margin note pointing back at the button. */}
        <p
          aria-hidden="true"
          className="flex -rotate-2 items-center gap-2 font-serif text-experience text-pen italic"
        >
          <PenArrow className="h-4 w-12 shrink-0 -scale-x-100 rtl:scale-x-100" />
          start here
        </p>
      </div>
    </section>
  )
}
