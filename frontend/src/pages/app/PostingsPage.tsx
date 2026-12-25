import { useId } from 'react'
import { useLocation } from 'react-router'
import { ButtonLink } from '../../components/Button'
import { PenArrow } from '../../components/PenMarks'
import TextLink from '../../components/TextLink'
import AppPage from './AppPage'
import LoadProblem from './experience/LoadProblem'
import { useLoad } from './experience/useLoad'
import { POSTINGS, type PostingSummary } from './postings/postingsApi'
import { postingDates } from './postings/wording'

/** What a page that sent the reader here wants said (see PostingPage). */
export type PostingsNotice = { deleted?: string }

/**
 * The reader's saved job postings, newest first, and the way to add one.
 * Each posting opens on its own page.
 */
export default function PostingsPage() {
  const [load, retry] = useLoad<{ postings: PostingSummary[] }>(POSTINGS)
  const notice = (useLocation().state as PostingsNotice | null)?.deleted
  const listHeading = useId()
  const postings = load.status === 'loaded' ? load.data.postings : undefined

  return (
    <AppPage heading="Job postings">
      <p className="mt-6 max-w-prose">
        The job postings you’ve saved. Paste the text of each one, so you still have it when the
        advertisement is taken down.
      </p>

      {/* Kept mounted, so what appears in it is announced. */}
      <div role="status" aria-atomic="false" className="not-empty:mt-6">
        {load.status === 'loading' && <p>Loading your job postings…</p>}
        {load.status === 'loaded' && notice && <p>Deleted “{notice}”.</p>}
      </div>

      {load.status === 'failed' && (
        <LoadProblem error={load.error} retry={retry} what="your job postings" />
      )}

      {postings && postings.length === 0 && <EmptyState />}

      {postings && postings.length > 0 && (
        <>
          <ButtonLink to="/app/postings/new" className="mt-8">
            Add a job posting
          </ButtonLink>
          <section aria-labelledby={listHeading} className="mt-12">
            <h2 id={listHeading}>Your job postings</h2>
            <ul className="mt-6 max-w-prose border-t border-rule">
              {postings.map((posting) => (
                <li key={posting.id} className="grid gap-1 border-b border-rule py-4">
                  <TextLink
                    variant="standalone"
                    to={`/app/postings/${posting.id}`}
                    className="w-fit max-w-full text-body font-bold wrap-anywhere"
                  >
                    {posting.title}
                  </TextLink>
                  <p className="wrap-anywhere">{posting.company}</p>
                  <p className="text-small text-graphite">{postingDates(posting)}</p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </AppPage>
  )
}

/** No postings yet: say what to add first, and how. */
function EmptyState() {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="mt-12 max-w-prose">
      <h2 id={heading}>No job postings yet</h2>
      <p className="mt-4">
        Find a job posting you’re curious about, copy its text, and paste it here with the company’s
        name and the title. You can add the link too, to go back and apply.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <ButtonLink to="/app/postings/new">Add your first job posting</ButtonLink>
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
