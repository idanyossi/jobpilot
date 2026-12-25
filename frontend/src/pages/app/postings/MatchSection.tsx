import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ApiError } from '../../../api'
import { Button } from '../../../components/Button'
import TextLink from '../../../components/TextLink'
import { scoreWord } from '../../landing/demo/wording'
import LoadProblem from '../experience/LoadProblem'
import { useLoad } from '../experience/useLoad'
import { UNREACHABLE } from '../experience/wording'
import { matchPath, retryMatch, type Match, type Requirement } from './postingsApi'
import { matchNews, WAITING } from './wording'

/** The stand-in for a real model (backend/internal/matching/fake.go). */
const FAKE_MODEL = 'fake'

/** Whether the match moves on by itself, without the reader doing something first. */
const inProgress = (match: Match) =>
  match.status === 'waiting' && (match.waitingFor === 'model' || match.waitingFor === 'lines')

/**
 * A posting's Match: where it is while it is worked out, then its score,
 * Match reasons with the lines they cite, and Gaps. Everything the model or
 * the posting wrote is shown as text.
 */
export default function MatchSection({ postingId }: { postingId: number }) {
  const heading = useId()
  const progress = useRef<HTMLDivElement>(null)
  const [load, reload, update] = useLoad<{ match: Match }>(matchPath(postingId), {
    refreshWhile: ({ match }) => inProgress(match),
  })
  const [retrying, setRetrying] = useState(false)
  const [problem, setProblem] = useState<string>()
  const match = load.status === 'loaded' ? load.data.match : undefined

  // The outcome is announced only to a reader who saw the match in progress.
  const [sawProgress, setSawProgress] = useState(false)
  if (match && inProgress(match) && !sawProgress) setSawProgress(true)

  async function retry() {
    if (retrying) return
    setRetrying(true)
    setProblem(undefined)
    try {
      const answer = await retryMatch(postingId)
      // The button goes away with the failure, so focus moves to the
      // sentence, which now says the match is being worked out.
      flushSync(() => {
        setRetrying(false)
        update(answer)
      })
      progress.current?.focus()
    } catch (error) {
      setRetrying(false)
      setProblem(error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE)
    }
  }

  return (
    <section aria-labelledby={heading} className="mt-12 max-w-prose">
      <h2 id={heading} className="font-serif text-h2 font-semibold">
        Match
      </h2>
      <div ref={progress} role="status" tabIndex={-1} className="has-[p:not(.sr-only)]:mt-4">
        {load.status === 'loading' && <p>Loading the match…</p>}
        {match?.status === 'waiting' && <p>{WAITING[match.waitingFor]}</p>}
        {match && match.status !== 'waiting' && sawProgress && (
          <p className="sr-only">{matchNews(match)}</p>
        )}
      </div>

      {load.status === 'failed' && (
        <LoadProblem error={load.error} retry={reload} what="this match" />
      )}

      {match?.status === 'waiting' && !inProgress(match) && (
        <p className="mt-2">
          <TextLink
            to={match.waitingFor === 'experience' ? '/app/experience/new' : '/app/experience'}
          >
            {match.waitingFor === 'experience' ? 'Add experience' : 'Go to your experience'}
          </TextLink>
        </p>
      )}

      {match?.status === 'failed' && (
        <div className="mt-4 grid justify-items-start gap-4">
          <p>This match couldn’t be worked out. {match.failure}</p>
          <Button onClick={retry} aria-disabled={retrying || undefined}>
            {retrying ? 'Sending…' : 'Try the match again'}
          </Button>
          {problem && <p role="alert">{problem}</p>}
        </div>
      )}

      {match?.status === 'ready' && <Result match={match} />}
    </section>
  )
}

function Result({ match }: { match: Extract<Match, { status: 'ready' }> }) {
  const requirements = match.requirements ?? []
  const gaps = requirements.filter((r) => r.verdict === 'not_shown')
  const judged = requirements.filter((r) => r.verdict !== 'not_shown')
  // A reason that has lost every line it cited has nothing left to rest on.
  const reasons = judged.filter((r) => r.lines.length > 0)
  const lost = judged.length - reasons.length

  return (
    <>
      {match.model === FAKE_MODEL && (
        <p className="mt-4 border-l-2 border-graphite pl-4">
          <strong>This is a trial result, not a real judgement.</strong> This copy of JobPilot has
          no language model, so it only compared words. Don’t decide anything by it.
        </p>
      )}
      {match.score === undefined ? (
        <p className="mt-4">
          No score: JobPilot found nothing in this text that the employer asks for. If something is
          missing, correct the job posting’s text.
        </p>
      ) : (
        <p className="mt-4 text-experience">
          <strong>Match score: {match.score} out of 100.</strong> {scoreWord(match.score)}.
        </p>
      )}
      {!!match.linesMissed && (
        <p className="mt-2 text-small">
          {match.linesMissed === 1
            ? '1 of your lines couldn’t be processed, so this match didn’t look at it.'
            : `${match.linesMissed} of your lines couldn’t be processed, so this match didn’t look at them.`}{' '}
          <TextLink to="/app/experience">Go to your experience</TextLink>
        </p>
      )}

      {requirements.length > 0 && (
        <>
          <h3 className="mt-8 font-bold">Match reasons</h3>
          {reasons.length > 0 && (
            <ol className="mt-2 list-decimal space-y-6 pl-6">
              {reasons.map((reason, index) => (
                <Reason key={index} reason={reason} />
              ))}
            </ol>
          )}
          {judged.length === 0 && (
            <p className="mt-2">Your experience shows nothing that this job posting asks for.</p>
          )}
          {lost > 0 && (
            <p className="mt-4 text-small">
              {lost === 1
                ? '1 match reason isn’t shown, because the lines it cited were deleted.'
                : `${lost} match reasons aren’t shown, because the lines they cited were deleted.`}
            </p>
          )}

          <h3 className="mt-8 font-bold">Gaps</h3>
          {gaps.length > 0 ? (
            <>
              <p className="mt-2">
                The job posting asks for these, and your experience doesn’t show them:
              </p>
              <ul className="mt-2 list-disc space-y-2 pl-6">
                {gaps.map((gap, index) => (
                  <li key={index} className="wrap-anywhere">
                    <bdi>{gap.text}</bdi> <Kind requirement={gap} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="mt-2">None.</p>
          )}
        </>
      )}
    </>
  )
}

const Kind = ({ requirement }: { requirement: Requirement }) => (
  <span className="text-small text-graphite">
    ({requirement.mustHave ? 'must-have' : 'nice-to-have'}
    {requirement.verdict === 'partly_shown' && ', partly shown'})
  </span>
)

function Reason({ reason }: { reason: Requirement }) {
  return (
    <li className="wrap-anywhere">
      <p>
        <strong>
          <bdi>{reason.text}</bdi>
        </strong>{' '}
        <Kind requirement={reason} />
      </p>
      {reason.reason && (
        <p className="mt-1" dir="auto">
          {reason.reason}
        </p>
      )}
      <p className="mt-2 text-small text-graphite">
        {reason.lines.length === 1 ? 'Cited line:' : 'Cited lines:'}
      </p>
      <ul className="mt-1 space-y-2">
        {reason.lines.map((line) => (
          <li key={line.id} className="border-l-2 border-rule pl-4">
            <p className="font-serif text-experience" dir="auto">
              {line.text}
            </p>
            <p className="text-small text-graphite">
              {line.section && (
                <>
                  <bdi>{line.section}</bdi>, in{' '}
                </>
              )}
              <TextLink to={`/app/experience/${line.document.id}`}>{line.document.title}</TextLink>
            </p>
          </li>
        ))}
      </ul>
    </li>
  )
}
