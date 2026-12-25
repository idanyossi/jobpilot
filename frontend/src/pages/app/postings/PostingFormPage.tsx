import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ApiError } from '../../../api'
import { Button } from '../../../components/Button'
import Form, { FormStatus } from '../../../components/Form'
import { PenAlert } from '../../../components/PenMarks'
import TextField, { TextAreaField } from '../../../components/TextField'
import TextLink from '../../../components/TextLink'
import AppPage from '../AppPage'
import { UNREACHABLE } from '../experience/wording'
import LoadProblem from '../experience/LoadProblem'
import { isNotFound, useLoad } from '../experience/useLoad'
import {
  addPosting,
  postingPath,
  updatePosting,
  type Posting,
  type PostingDraft,
} from './postingsApi'
import { BackToList, PostingNotFound, type PostingNotice } from './PostingPage'
import { isWebAddress, MAX_NAME_LENGTH, MAX_TEXT_BYTES, MAX_URL_LENGTH } from './wording'

type Field = keyof PostingDraft
type Errors = Partial<Record<Field, string>>

/** The fields in page order: the first with an error gets focus. */
const FIELDS: Field[] = ['company', 'title', 'url', 'text']

/** The API's messages, said here before a request is sent. */
const MESSAGES = {
  companyMissing: 'Give the company’s name, such as “Kettleby Freight”.',
  companyTooLong: `Use at most ${MAX_NAME_LENGTH} characters for the company.`,
  titleMissing: 'Give the posting’s title, such as “Senior Backend Engineer”.',
  titleTooLong: `Use at most ${MAX_NAME_LENGTH} characters for the title.`,
  urlInvalid: 'Use a link that starts with http:// or https://, or leave it empty.',
  urlTooLong: 'That link is longer than 2,000 characters. Use a shorter one, or leave it empty.',
  textMissing: 'Paste the text of the job posting.',
  textTooLarge: 'That’s more than 100 KB of text. Paste only the posting itself.',
  notText: 'That isn’t plain text. Copy the text of the posting and paste it here.',
}

/** Where the API puts a problem with one field, by its error code. */
const FIELD_CODES: Record<string, Field> = {
  company_missing: 'company',
  company_too_long: 'company',
  title_missing: 'title',
  title_too_long: 'title',
  url_invalid: 'url',
  url_too_long: 'url',
  text_missing: 'text',
  text_too_large: 'text',
  not_text: 'text',
}

const bytes = (text: string) => new TextEncoder().encode(text).length

/** What pasted text can't contain: control characters, or bytes that weren't UTF-8. */
// eslint-disable-next-line no-control-regex -- finding control characters is the point
const NOT_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F�]/

const CHECKS: Record<Field, (value: string) => string | undefined> = {
  company(value) {
    const name = value.trim()
    if (!name) return MESSAGES.companyMissing
    if (name.length > MAX_NAME_LENGTH) return MESSAGES.companyTooLong
  },
  title(value) {
    const name = value.trim()
    if (!name) return MESSAGES.titleMissing
    if (name.length > MAX_NAME_LENGTH) return MESSAGES.titleTooLong
  },
  url(value) {
    const link = value.trim()
    if (!link) return
    if (link.length > MAX_URL_LENGTH) return MESSAGES.urlTooLong
    if (!isWebAddress(link)) return MESSAGES.urlInvalid
  },
  text(value) {
    if (NOT_TEXT.test(value)) return MESSAGES.notText
    if (!value.trim()) return MESSAGES.textMissing
    if (bytes(value) > MAX_TEXT_BYTES) return MESSAGES.textTooLarge
  },
}

/**
 * Adding a job posting (`/app/postings/new`), or correcting one
 * (`/app/postings/:id/edit`): the company, the title, a link if there is one,
 * and the pasted text.
 */
export default function PostingFormPage({ mode }: { mode: 'add' | 'edit' }) {
  return mode === 'add' ? <AddPosting /> : <EditPosting />
}

function AddPosting() {
  return (
    <AppPage heading="Add a job posting" before={<BackToList />}>
      <p className="mt-6 max-w-prose">
        Paste the text of the job posting, with its company and title. JobPilot only keeps the link;
        it never opens it.
      </p>
      <PostingForm
        initial={{ company: '', title: '', url: '', text: '' }}
        cancelTo="/app/postings"
      />
    </AppPage>
  )
}

function EditPosting() {
  const { id = '' } = useParams()
  const [load, retry] = useLoad<{ posting: Posting }>(postingPath(id))

  if (load.status === 'failed' && isNotFound(load.error)) return <PostingNotFound />
  const posting = load.status === 'loaded' ? load.data.posting : undefined
  return (
    <AppPage
      heading={posting ? `Correct “${posting.title}”` : 'Correct a job posting'}
      before={<BackToList />}
    >
      <div role="status" className="not-empty:mt-6">
        {load.status === 'loading' && <p>Loading the job posting…</p>}
      </div>
      {load.status === 'failed' && (
        <LoadProblem error={load.error} retry={retry} what="this job posting" />
      )}
      {posting && (
        <>
          <p className="mt-6 max-w-prose">
            Fix what you pasted wrongly. Saving replaces what’s there.
          </p>
          <PostingForm
            id={posting.id}
            initial={{
              company: posting.company,
              title: posting.title,
              url: posting.url,
              text: posting.text,
            }}
            cancelTo={`/app/postings/${posting.id}`}
          />
        </>
      )}
    </AppPage>
  )
}

/**
 * What the last submit found, until the reader changes something: errors at
 * the fields (announced in the status), or one problem with the whole form.
 */
type Result = { attempt: number } & ({ errors: string[] } | { problem: string })

function PostingForm({
  id,
  initial,
  cancelTo,
}: {
  id?: number
  initial: PostingDraft
  cancelTo: string
}) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)
  const editing = id !== undefined

  function report(found: Errors, form: HTMLFormElement) {
    setErrors(found)
    const messages = FIELDS.map((field) => found[field]).filter((m) => m !== undefined)
    setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, errors: messages }))
    // Go to the first field to fix: a screen reader then reads its error.
    const first = FIELDS.find((field) => found[field])
    if (first) form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  // Changing a field updates or clears its error, never raises a new one.
  function change(field: Field, value: string) {
    setDraft((d) => ({ ...d, [field]: value }))
    setErrors((shown) => (shown[field] ? { ...shown, [field]: CHECKS[field](value) } : shown))
  }

  async function submit(form: HTMLFormElement) {
    // One request at a time; the button stays focusable and says it's busy.
    if (pending) return
    const found: Errors = {}
    for (const field of FIELDS) found[field] = CHECKS[field](draft[field])
    if (FIELDS.some((field) => found[field])) return report(found, form)

    setErrors({})
    setResult(undefined)
    setPending(true)
    const sent = {
      ...draft,
      company: draft.company.trim(),
      title: draft.title.trim(),
      url: draft.url.trim(),
    }
    try {
      const { posting } = editing ? await updatePosting(id, sent) : await addPosting(sent)
      const state: PostingNotice = { saved: editing ? 'corrected' : 'added' }
      navigate(`/app/postings/${posting.id}`, { state })
    } catch (error) {
      setPending(false)
      const field = error instanceof ApiError ? FIELD_CODES[error.code ?? ''] : undefined
      if (field) return report({ [field]: (error as ApiError).message }, form)
      const problem = error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE
      setResult((last) => ({ attempt: (last?.attempt ?? 0) + 1, problem }))
    }
  }

  return (
    <>
      <Form
        aria-label={editing ? 'Correct the job posting' : 'Add a job posting'}
        onSubmit={submit}
        className="mt-8 max-w-prose"
      >
        <TextField
          label="Company"
          name="company"
          autoComplete="off"
          required
          maxLength={MAX_NAME_LENGTH}
          value={draft.company}
          error={errors.company}
          onChange={(event) => change('company', event.currentTarget.value)}
        />
        <TextField
          label="Title"
          name="title"
          hint="The role, such as “Senior Backend Engineer”."
          autoComplete="off"
          required
          maxLength={MAX_NAME_LENGTH}
          value={draft.title}
          error={errors.title}
          onChange={(event) => change('title', event.currentTarget.value)}
        />
        <TextField
          label="Link (optional)"
          name="url"
          type="url"
          inputMode="url"
          hint="Where you found it, starting with https:// or http://. JobPilot only keeps it, so you can go back and apply."
          autoComplete="off"
          spellCheck={false}
          value={draft.url}
          error={errors.url}
          onChange={(event) => change('url', event.currentTarget.value)}
        />
        <TextAreaField
          label="Text of the job posting"
          name="text"
          rows={14}
          spellCheck
          hint="Paste it here. Up to 100 KB."
          value={draft.text}
          error={errors.text}
          onChange={(event) => change('text', event.currentTarget.value)}
        />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button type="submit" aria-disabled={pending || undefined}>
            {editing
              ? pending
                ? 'Saving…'
                : 'Save changes'
              : pending
                ? 'Saving…'
                : 'Save job posting'}
          </Button>
          <TextLink variant="standalone" to={cancelTo} className="text-small">
            Cancel
          </TextLink>
        </div>
      </Form>
      <FormStatus>
        {result && 'problem' in result && (
          <p
            key={result.attempt}
            className="mt-6 flex max-w-prose -rotate-1 items-start gap-2 font-serif text-experience text-error italic"
          >
            <PenAlert className="mt-1 size-6 shrink-0" draw />
            <span>{result.problem}</span>
          </p>
        )}
        {result && 'errors' in result && result.errors.length > 0 && (
          <p key={result.attempt} className="sr-only">
            {result.errors.join(' ')}
          </p>
        )}
      </FormStatus>
    </>
  )
}
