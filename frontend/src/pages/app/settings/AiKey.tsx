import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { api } from '../../../api'
import { Button } from '../../../components/Button'
import Form from '../../../components/Form'
import TextButton from '../../../components/TextButton'
import TextField from '../../../components/TextField'
import LoadProblem from '../experience/LoadProblem'
import { useLoad } from '../experience/useLoad'
import FormFeedback from './FormFeedback'
import { useFormFeedback } from './useFormFeedback'

const KEY_PATH = '/account/ai-key'

/** All the API ever says about a key: whether there is one, its provider and its hint. */
type KeyView = { configured: boolean; provider?: string; hint?: string }

const PROVIDERS: Record<string, string> = { openai: 'OpenAI' }

const FIELDS = ['key'] as const
const FIELD_CODES: Record<string, 'key'> = { key_rejected: 'key', key_bad_format: 'key' }

const check = (value: string) => (value.trim() ? undefined : 'Paste your OpenAI API key.')

/**
 * Your AI key: the reader's own key for OpenAI. The page never holds the key
 * longer than the form field: it goes to the API once, and the API answers
 * with a hint only (such as “…abcd”). The key is never put in the address,
 * in browser storage, or in what the page shows.
 */
export default function AiKey() {
  const [load, retry, update] = useLoad<KeyView>(KEY_PATH)
  const feedback = useFormFeedback(FIELDS)
  const [editing, setEditing] = useState(false)
  const [news, setNews] = useState<string>()
  const [removing, setRemoving] = useState(false)
  const saved = useRef<HTMLParagraphElement>(null)
  const field = useRef<HTMLFormElement>(null)
  // Where focus goes once the next render has put it there (the form comes and goes).
  const focusNext = useRef<'saved' | 'field'>(undefined)
  useEffect(() => {
    const next = focusNext.current
    focusNext.current = undefined
    if (next === 'saved') saved.current?.focus()
    if (next === 'field') field.current?.querySelector('input')?.focus()
  })

  if (load.status === 'loading') return <p className="mt-4">Loading your key…</p>
  if (load.status === 'failed') return <LoadProblem error={load.error} retry={retry} />

  const current = load.data
  const showForm = !current.configured || editing

  async function submit(form: HTMLFormElement) {
    if (feedback.pending) return
    const key = String(new FormData(form).get('key')).trim()
    setNews(undefined)
    const found = check(key)
    if (found) return feedback.report({ key: found }, form)

    feedback.clear()
    feedback.setPending(true)
    try {
      const view = await api<KeyView>(KEY_PATH, {
        method: 'PUT',
        body: JSON.stringify({ provider: 'openai', key }),
      })
      feedback.setPending(false)
      form.reset()
      update(view)
      setEditing(false)
      setNews('Key saved. OpenAI accepted it.')
      focusNext.current = 'saved'
    } catch (error) {
      feedback.fail(error, form, FIELD_CODES)
    }
  }

  async function remove() {
    if (removing) return
    setRemoving(true)
    feedback.clear()
    try {
      update(await api<KeyView>(KEY_PATH, { method: 'DELETE' }).then(() => ({ configured: false })))
      setNews('Key removed. JobPilot no longer has it.')
      focusNext.current = 'field'
    } catch {
      setNews('JobPilot couldn’t remove the key. Try again in a moment.')
    } finally {
      setRemoving(false)
    }
  }

  function change(event: ChangeEvent<HTMLInputElement>) {
    feedback.typed('key', check, event.currentTarget.value)
    setNews(undefined)
  }

  return (
    <>
      <p className="mt-4">
        JobPilot works on your own AI key, so you decide what is sent and who pays for it. It is
        stored encrypted and shown here only as its last four characters. When you save it, JobPilot
        checks it with OpenAI, and refuses a key OpenAI doesn’t accept. If this installation embeds
        your Experience with OpenAI, the key is also used for that.
      </p>

      {current.configured && (
        <p ref={saved} tabIndex={-1} className="mt-6 font-bold outline-offset-4">
          {PROVIDERS[current.provider ?? ''] ?? current.provider} key saved, ending {current.hint}
        </p>
      )}
      {current.configured && !editing && (
        <div className="mt-2 flex flex-wrap gap-x-6">
          <TextButton
            onClick={() => {
              setNews(undefined)
              setEditing(true)
              focusNext.current = 'field'
            }}
          >
            Replace key
          </TextButton>
          <TextButton onClick={remove} aria-disabled={removing || undefined}>
            Remove key
          </TextButton>
        </div>
      )}

      {showForm && (
        <Form ref={field} aria-label="Your AI key" onSubmit={submit} className="mt-6">
          <TextField
            label={current.configured ? 'New OpenAI API key' : 'OpenAI API key'}
            name="key"
            type="password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            required
            hint="Create or copy it in your OpenAI account. It’s kept on our server only, encrypted."
            error={feedback.errors.key}
            onChange={change}
          />
          <div className="flex flex-wrap items-center gap-x-6">
            <Button type="submit" aria-disabled={feedback.pending || undefined}>
              {feedback.pending ? 'Checking with OpenAI…' : 'Save key'}
            </Button>
            {current.configured && (
              <TextButton
                onClick={() => {
                  feedback.clear()
                  setEditing(false)
                }}
              >
                Cancel
              </TextButton>
            )}
          </div>
        </Form>
      )}
      <FormFeedback problem={feedback.problem} announced={feedback.announced}>
        {news && <p className="mt-6">{news}</p>}
      </FormFeedback>
    </>
  )
}
