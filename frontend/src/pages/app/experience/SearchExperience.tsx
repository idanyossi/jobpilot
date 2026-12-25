import { useId, useState } from 'react'
import { ApiError } from '../../../api'
import { Button } from '../../../components/Button'
import Form, { FormStatus } from '../../../components/Form'
import Surface from '../../../components/Surface'
import TextField, { FieldError } from '../../../components/TextField'
import TextLink from '../../../components/TextLink'
import {
  searchExperience,
  type DocumentRef,
  type DocumentSummary,
  type SearchResult,
} from './experienceApi'
import LoadProblem from './LoadProblem'
import {
  formatSimilarity,
  MAX_QUERY_LENGTH,
  searchCoverage,
  searchOutcome,
  UNREACHABLE,
} from './wording'

/** What the API calls a problem with the query itself: shown at the field. */
const QUERY_CODES = ['query_missing', 'query_too_long']

function queryError(query: string): string | undefined {
  if (!query.trim()) return 'Type what to look for, such as “led a team”.'
  // Characters as the API counts them: an emoji is one, not two.
  if ([...query.trim()].length > MAX_QUERY_LENGTH) {
    return `Use at most ${MAX_QUERY_LENGTH} characters for a search.`
  }
}

/**
 * How the last search ended. `docs` are the documents as they were then: they
 * say which lines the search could cover.
 */
type Outcome = { attempt: number } & (
  | { invalid: string }
  | { failed: unknown }
  | { query: string; results: SearchResult[]; docs: DocumentSummary[] }
)

/**
 * "Search your experience": finds the reader's lines nearest in meaning to
 * what they type. The query stays out of the address bar, since it can say as
 * much about the reader as their resume does.
 */
export default function SearchExperience({ docs }: { docs: DocumentSummary[] }) {
  const heading = useId()
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string>()
  const [outcome, setOutcome] = useState<Outcome>()
  const [pending, setPending] = useState(false)

  const attempt = (outcome?.attempt ?? 0) + 1

  function refuse(message: string, form: HTMLFormElement) {
    setError(message)
    setOutcome({ attempt, invalid: message })
    form.querySelector('input')?.focus()
  }

  async function submit(form: HTMLFormElement) {
    // One search at a time, so an old answer can't replace a newer one.
    if (pending) return
    const invalid = queryError(query)
    if (invalid) return refuse(invalid, form)

    const asked = query.trim()
    setError(undefined)
    setPending(true)
    try {
      const { results } = await searchExperience(asked)
      setOutcome({ attempt, query: asked, results, docs })
    } catch (failed) {
      if (failed instanceof ApiError && QUERY_CODES.includes(failed.code ?? '')) {
        refuse(failed.message, form)
      } else {
        setOutcome({ attempt, failed })
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <section aria-labelledby={heading} className="mt-12 max-w-prose">
      <h2 id={heading}>Search your experience</h2>
      <Form role="search" aria-labelledby={heading} onSubmit={submit} className="mt-6">
        <TextField
          label="What to look for"
          name="query"
          type="search"
          autoComplete="off"
          required
          hint="Something you did or know, such as “led a team”. JobPilot compares meaning, not only words."
          value={query}
          error={error}
          onChange={(event) => {
            const { value } = event.currentTarget
            setQuery(value)
            // Typing clears or updates an error, never raises a new one.
            setError((shown) => shown && queryError(value))
          }}
        />
        <Button type="submit" aria-disabled={pending || undefined} className="justify-self-start">
          {pending ? 'Searching…' : 'Search'}
        </Button>
      </Form>

      <FormStatus>
        {outcome && (
          // The key announces an outcome again when a search repeats it.
          <div key={outcome.attempt}>
            {'invalid' in outcome && <p className="sr-only">{outcome.invalid}</p>}
            {'failed' in outcome && <Problem error={outcome.failed} />}
            {'results' in outcome && (
              <>
                <p className="mt-6 wrap-anywhere">
                  {searchOutcome(outcome.query, outcome.results.length, outcome.docs)}
                </p>
                {outcome.results.length > 0 && <Coverage docs={outcome.docs} />}
              </>
            )}
          </div>
        )}
      </FormStatus>

      {outcome && 'results' in outcome && outcome.results.length > 0 && (
        <Results results={outcome.results} />
      )}
    </section>
  )
}

/** Why a search failed: the API's reason when it is one for the reader. */
function Problem({ error }: { error: unknown }) {
  if (error instanceof ApiError && error.status === 401) {
    return <LoadProblem error={error} retry={() => {}} />
  }
  const hasReason =
    error instanceof ApiError && (error.status < 500 || error.code === 'embedder_failed')
  return (
    <div className="mt-6">
      <FieldError>{hasReason ? error.message : UNREACHABLE}</FieldError>
    </div>
  )
}

/** Says so when some lines have no vector yet, so the search passed them over. */
function Coverage({ docs }: { docs: DocumentSummary[] }) {
  const missing = searchCoverage(docs)
  return missing && <p className="mt-2 text-small text-graphite">{missing}</p>
}

/** The lines found, on a sheet, nearest first. */
function Results({ results }: { results: SearchResult[] }) {
  const heading = useId()
  return (
    <Surface as="section" aria-labelledby={heading} className="mt-6">
      <h3 id={heading} className="font-sans text-small font-bold">
        Nearest lines
      </h3>
      <p className="mt-1 text-caption text-graphite">
        Use similarity to compare these lines with each other. Even the right line rarely comes near
        1, and your nearest lines are shown even when none is about your search.
      </p>
      <ol className="mt-2 divide-y divide-rule">
        {results.map((result) => (
          <li key={result.id} className="grid gap-1 py-4 wrap-anywhere last:pb-0">
            <p className="font-serif text-experience">{result.text}</p>
            {result.section && <p className="text-small text-graphite">{result.section}</p>}
            <p className="text-small">
              In <DocumentLink doc={result.document} />
              {result.alsoIn.length > 0 && result.alsoIn.length <= ALSO_IN_SHOWN && (
                <>
                  , also in{' '}
                  {result.alsoIn.map((doc, i) => (
                    <span key={doc.id}>
                      {i > 0 && (i === result.alsoIn.length - 1 ? ' and ' : ', ')}
                      <DocumentLink doc={doc} />
                    </span>
                  ))}
                </>
              )}
            </p>
            {result.alsoIn.length > ALSO_IN_SHOWN && <ManyDocuments docs={result.alsoIn} />}
            <p className="text-small text-graphite">
              Similarity{' '}
              <span className="lining-nums tabular-nums">
                {formatSimilarity(result.similarity)}
              </span>
            </p>
          </li>
        ))}
      </ol>
    </Surface>
  )
}

const DocumentLink = ({ doc }: { doc: DocumentRef }) => (
  <TextLink to={`/app/experience/${doc.id}`}>{doc.title}</TextLink>
)

/** More documents than this fold away: some people have a resume per application. */
const ALSO_IN_SHOWN = 3

function ManyDocuments({ docs }: { docs: DocumentRef[] }) {
  return (
    <details className="text-small">
      <summary className="w-fit cursor-pointer py-1">Also in {docs.length} other documents</summary>
      <ul className="ps-4">
        {docs.map((doc) => (
          <li key={doc.id} className="py-1">
            <DocumentLink doc={doc} />
          </li>
        ))}
      </ul>
    </details>
  )
}
