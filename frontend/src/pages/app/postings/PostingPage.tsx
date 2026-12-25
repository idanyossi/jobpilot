import { useId } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { ButtonLink } from '../../../components/Button'
import ConfirmDelete from '../../../components/ConfirmDelete'
import Surface from '../../../components/Surface'
import TextLink from '../../../components/TextLink'
import AppPage from '../AppPage'
import LoadProblem from '../experience/LoadProblem'
import { isNotFound, useLoad } from '../experience/useLoad'
import type { PostingsNotice } from '../PostingsPage'
import MatchSection from './MatchSection'
import { deletePosting, postingPath, type Posting } from './postingsApi'
import { isWebAddress, linkHost, postingDates, postingName } from './wording'

/** What the add and correct form says here after saving (see PostingFormPage). */
export type PostingNotice = { saved?: 'added' | 'corrected' }

/** The link above every job posting page, back to the list. */
export const BackToList = () => (
  <TextLink variant="standalone" to="/app/postings" className="mb-6 text-small">
    <span aria-hidden="true">←</span> All job postings
  </TextLink>
)

/** One job posting: its company, link and text, and the ways to correct or delete it. */
export default function PostingPage() {
  const { id = '' } = useParams()
  const [load, retry] = useLoad<{ posting: Posting }>(postingPath(id))
  const saved = (useLocation().state as PostingNotice | null)?.saved

  if (load.status === 'failed' && isNotFound(load.error)) return <PostingNotFound />

  const posting = load.status === 'loaded' ? load.data.posting : undefined
  return (
    <AppPage heading={posting?.title ?? 'Job posting'} before={<BackToList />}>
      <div role="status" aria-atomic="false" className="not-empty:mt-6">
        {load.status === 'loading' && <p>Loading the job posting…</p>}
        {posting && saved && (
          <p>{saved === 'added' ? 'Saved. It’s in your list now.' : 'Corrected and saved.'}</p>
        )}
      </div>

      {load.status === 'failed' && (
        <LoadProblem error={load.error} retry={retry} what="this job posting" />
      )}

      {posting && (
        <>
          <p className="mt-4 text-experience font-bold wrap-anywhere">{posting.company}</p>
          <p className="mt-1 text-small text-graphite">{postingDates(posting)}</p>
          {posting.url && isWebAddress(posting.url) && (
            <p className="mt-2">
              {/* The link leaves JobPilot: a new tab, with no way back into this one. */}
              <TextLink
                href={posting.url}
                target="_blank"
                rel="noopener noreferrer"
                className="wrap-anywhere"
              >
                Open the job posting at {linkHost(posting.url)}
                <span className="sr-only"> (opens in a new tab)</span>
              </TextLink>
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
            <ButtonLink to={`/app/postings/${posting.id}/edit`}>
              Correct this job posting
            </ButtonLink>
            <DeletePosting posting={posting} />
          </div>
          <MatchSection postingId={posting.id} />
          <PostingText text={posting.text} />
        </>
      )}
    </AppPage>
  )
}

/**
 * The posting's text on a sheet. It is untrusted, so it is a text node, never
 * HTML; `whitespace-pre-wrap` keeps the line breaks, and long unbroken words
 * wrap instead of overflowing.
 */
function PostingText({ text }: { text: string }) {
  const heading = useId()
  return (
    <Surface as="section" aria-labelledby={heading} className="mt-12 max-w-prose">
      <h2 id={heading} className="font-sans text-small font-bold">
        Text of the job posting
      </h2>
      <p className="mt-4 font-serif text-experience whitespace-pre-wrap wrap-anywhere">{text}</p>
    </Surface>
  )
}

/** The posting doesn't exist, or belongs to someone else: the API says the same. */
export function PostingNotFound() {
  return (
    <AppPage heading="Job posting not found" before={<BackToList />}>
      <p className="mt-6 max-w-prose">
        There’s no such job posting. It may have been deleted, or the address may be mistyped.
      </p>
    </AppPage>
  )
}

function DeletePosting({ posting }: { posting: Posting }) {
  const navigate = useNavigate()
  return (
    <ConfirmDelete
      question={`Delete “${postingName(posting)}”?`}
      confirm="Delete job posting"
      confirming="Deleting…"
      remove={() => deletePosting(posting.id)}
      onDeleted={() =>
        navigate('/app/postings', {
          state: { deleted: postingName(posting) } satisfies PostingsNotice,
        })
      }
    >
      The job posting, its text and its match go. You can’t undo this.
    </ConfirmDelete>
  )
}
