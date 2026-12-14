import { useId, useState, type ChangeEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../../api'
import { Button } from '../../../components/Button'
import Form, { FormStatus } from '../../../components/Form'
import { PenAlert } from '../../../components/PenMarks'
import TextField, { FieldError, TextAreaField } from '../../../components/TextField'
import TextLink from '../../../components/TextLink'
import AppPage from '../AppPage'
import { BackToList, DocumentNotFound, type DocumentNotice } from './DocumentPage'
import {
  addDocument,
  documentPath,
  replaceDocument,
  type Draft,
  type ExperienceDocument,
  type Kind,
} from './experienceApi'
import LoadProblem from './LoadProblem'
import { isNotFound, useLoad } from './useLoad'
import { KIND_LABEL, MAX_TEXT_BYTES, MAX_TITLE_LENGTH, UNREACHABLE } from './wording'

type Field = 'title' | 'kind' | 'file' | 'text'
type Errors = Partial<Record<Field, string>>

/** The fields in page order: the first with an error gets focus. */
const FIELDS: Field[] = ['title', 'kind', 'file', 'text']

/** The API's messages, said here before a request is sent. */
const MESSAGES = {
  titleMissing: 'Give it a title, such as “Resume, backend roles”.',
  titleTooLong: `Use at most ${MAX_TITLE_LENGTH} characters for the title.`,
  textMissing: 'Paste the text of your resume or write-up, or upload a .txt or .md file.',
  textTooLarge: 'That’s more than 100 KB of text. Split it into smaller documents.',
  notText: 'That isn’t plain text. Upload a .txt or .md file, or paste the text.',
  fileType:
    'Choose a .txt or .md file. For a PDF or a Word file, copy its text and paste it below.',
  fileTooLarge: 'That file is over 100 KB. Upload a shorter one, or paste the part you need.',
  fileNotText: 'That file isn’t plain text. Save it as .txt or .md, or paste its text below.',
}

/** Where the API puts a problem with one field, by its error code. */
const FIELD_CODES: Record<string, Field> = {
  title_missing: 'title',
  title_too_long: 'title',
  kind_invalid: 'kind',
  text_missing: 'text',
  text_too_large: 'text',
  not_text: 'text',
  no_lines: 'text',
}

const bytes = (text: string) => new TextEncoder().encode(text).length

/** What a text file can't contain: control characters, or bytes that weren't UTF-8. */
// eslint-disable-next-line no-control-regex -- finding control characters is the point
const NOT_TEXT = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F�]/

function titleError(title: string) {
  const trimmed = title.trim()
  if (!trimmed) return MESSAGES.titleMissing
  if (trimmed.length > MAX_TITLE_LENGTH) return MESSAGES.titleTooLong
}

function textError(text: string) {
  if (NOT_TEXT.test(text)) return MESSAGES.notText
  if (!text.trim()) return MESSAGES.textMissing
  if (bytes(text) > MAX_TEXT_BYTES) return MESSAGES.textTooLarge
}

/**
 * Adding an Experience document (`/app/experience/new`), or replacing one
 * with a new version (`/app/experience/:id/replace`): a title, a kind, and the
 * text, pasted or read from a .txt or .md file into the text box, where the
 * reader can check it before saving.
 */
export default function DocumentFormPage({ mode }: { mode: 'add' | 'replace' }) {
  return mode === 'add' ? <AddDocument /> : <ReplaceDocument />
}

function AddDocument() {
  const [search] = useSearchParams()
  const kind: Kind = search.get('kind') === 'project' ? 'project' : 'resume'
  return (
    <AppPage heading="Add an experience document" before={<BackToList />}>
      <p className="mt-6 max-w-prose">
        Paste the text of a resume or a project write-up, or upload it as a .txt or .md file.
        JobPilot makes one line of each bullet or short paragraph, under its heading.
      </p>
      <DocumentForm initial={{ title: '', kind, text: '' }} cancelTo="/app/experience" />
    </AppPage>
  )
}

function ReplaceDocument() {
  const { id = '' } = useParams()
  const [load, retry] = useLoad<{ document: ExperienceDocument }>(documentPath(id))

  if (load.status === 'failed' && isNotFound(load.error)) return <DocumentNotFound />
  const doc = load.status === 'loaded' ? load.data.document : undefined
  return (
    <AppPage
      heading={doc ? `Replace “${doc.title}”` : 'Replace a document'}
      before={<BackToList />}
    >
      <div role="status" className="not-empty:mt-6">
        {load.status === 'loading' && <p>Loading the document…</p>}
      </div>
      {load.status === 'failed' && <LoadProblem error={load.error} retry={retry} />}
      {doc && (
        <>
          <p className="mt-6 max-w-prose">
            The new version takes this one’s place. JobPilot splits it into lines again, and the old
            lines are removed.
          </p>
          <DocumentForm
            id={doc.id}
            initial={{ title: doc.title, kind: doc.kind, text: doc.text }}
            cancelTo={`/app/experience/${doc.id}`}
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
type Result = { attempt: number } & ({ errors: string[] } | { problem: string } | { file: string })

function DocumentForm({
  id,
  initial,
  cancelTo,
}: {
  id?: number
  initial: Draft
  cancelTo: string
}) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [result, setResult] = useState<Result>()
  const [pending, setPending] = useState(false)
  const kindError = useId()
  const replacing = id !== undefined

  const next = (last?: Result) => (last?.attempt ?? 0) + 1

  function report(found: Errors, form: HTMLFormElement) {
    setErrors(found)
    const messages = FIELDS.map((field) => found[field]).filter((m) => m !== undefined)
    setResult((last) => ({ attempt: next(last), errors: messages }))
    // Go to the first field to fix: a screen reader then reads its error.
    const first = FIELDS.find((field) => found[field])
    if (first) form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
  }

  // Changing a field updates or clears its error, never raises a new one.
  function change(field: 'title' | 'text', value: string) {
    setDraft((d) => ({ ...d, [field]: value }))
    const check = field === 'title' ? titleError : textError
    setErrors((shown) => (shown[field] ? { ...shown, [field]: check(value) } : shown))
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    const fail = (message: string) => {
      setErrors((shown) => ({ ...shown, file: message }))
      setResult((last) => ({ attempt: next(last), errors: [message] }))
    }
    if (!/\.(txt|md|markdown)$/i.test(file.name)) return fail(MESSAGES.fileType)
    if (file.size > MAX_TEXT_BYTES) return fail(MESSAGES.fileTooLarge)
    const text = await file.text()
    if (NOT_TEXT.test(text)) return fail(MESSAGES.fileNotText)

    const name = file.name.replace(/\.[^.]+$/, '')
    setDraft((d) => ({
      ...d,
      text,
      title: d.title.trim() ? d.title : name.slice(0, MAX_TITLE_LENGTH),
    }))
    setErrors((shown) => ({ ...shown, file: undefined, text: undefined, title: undefined }))
    setResult((last) => ({
      attempt: next(last),
      file: `Read “${file.name}” into the text box. Check it, then ${replacing ? 'replace' : 'add'} it.`,
    }))
  }

  async function submit(form: HTMLFormElement) {
    // One request at a time; the button stays focusable and says it's busy.
    if (pending) return
    const found: Errors = { title: titleError(draft.title), text: textError(draft.text) }
    if (found.title || found.text) return report(found, form)

    setErrors({})
    setResult(undefined)
    setPending(true)
    const sent = { ...draft, title: draft.title.trim() }
    try {
      const { document } = replacing ? await replaceDocument(id, sent) : await addDocument(sent)
      const state: DocumentNotice = { saved: replacing ? 'replaced' : 'added' }
      navigate(`/app/experience/${document.id}`, { state })
    } catch (error) {
      setPending(false)
      const field = error instanceof ApiError ? FIELD_CODES[error.code ?? ''] : undefined
      if (field) return report({ [field]: (error as ApiError).message }, form)
      const problem = error instanceof ApiError && error.status < 500 ? error.message : UNREACHABLE
      setResult((last) => ({ attempt: next(last), problem }))
    }
  }

  return (
    <>
      <Form
        aria-label={replacing ? 'Replace the document' : 'Add an experience document'}
        onSubmit={submit}
        className="mt-8 max-w-prose"
      >
        <TextField
          label="Title"
          name="title"
          hint="So you can tell your documents apart, such as “Resume, backend roles”."
          autoComplete="off"
          required
          maxLength={MAX_TITLE_LENGTH}
          value={draft.title}
          error={errors.title}
          onChange={(event) => change('title', event.currentTarget.value)}
        />

        <fieldset aria-describedby={errors.kind ? kindError : undefined} className="grid gap-2">
          <legend className="mb-1 text-small font-bold">Kind</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(Object.keys(KIND_LABEL) as Kind[]).map((kind) => (
              <label
                key={kind}
                className="flex min-h-12 cursor-pointer items-center gap-3 rounded-sm border border-rule bg-sheet px-4 py-2 transition-colors duration-quick hover:border-pen has-checked:border-pen has-checked:ring-1 has-checked:ring-pen"
              >
                <input
                  type="radio"
                  name="kind"
                  value={kind}
                  checked={draft.kind === kind}
                  onChange={() => setDraft((d) => ({ ...d, kind }))}
                  className="size-4 shrink-0 accent-pen"
                />
                {KIND_LABEL[kind]}
              </label>
            ))}
          </div>
          {errors.kind && <FieldError id={kindError}>{errors.kind}</FieldError>}
        </fieldset>

        <TextField
          label="Upload a file (optional)"
          name="file"
          type="file"
          accept=".txt,.md,.markdown,text/plain,text/markdown"
          hint="A .txt or .md file, up to 100 KB. Its text goes into the box below."
          error={errors.file}
          onChange={chooseFile}
        />

        <TextAreaField
          label="Text"
          name="text"
          rows={14}
          spellCheck
          hint="Paste it here, or check what the file gave. Up to 100 KB."
          value={draft.text}
          error={errors.text}
          onChange={(event) => change('text', event.currentTarget.value)}
        />

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Button type="submit" aria-disabled={pending || undefined}>
            {replacing
              ? pending
                ? 'Replacing…'
                : 'Replace document'
              : pending
                ? 'Adding…'
                : 'Add document'}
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
        {result && 'file' in result && (
          <p key={result.attempt} className="sr-only">
            {result.file}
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
