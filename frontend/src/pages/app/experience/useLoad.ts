import { useEffect, useState } from 'react'
import { api, ApiError } from '../../../api'

export type Load<T> =
  { status: 'loading' } | { status: 'loaded'; data: T } | { status: 'failed'; error: unknown }

/**
 * Asks the API for `path` when the page mounts, and again on `retry()`.
 * Answers from an earlier path or attempt are ignored, so a slow answer can
 * never overwrite a newer one.
 */
export function useLoad<T>(path: string): [Load<T>, () => void] {
  const [attempt, setAttempt] = useState(0)
  const key = `${path}#${attempt}`
  const [result, setResult] = useState<{ key: string; load: Load<T> }>()

  useEffect(() => {
    let current = true
    api<T>(path).then(
      (data) => current && setResult({ key, load: { status: 'loaded', data } }),
      (error: unknown) => current && setResult({ key, load: { status: 'failed', error } }),
    )
    return () => {
      current = false
    }
  }, [path, key])

  const load: Load<T> = result?.key === key ? result.load : { status: 'loading' }
  return [load, () => setAttempt((n) => n + 1)]
}

/** Whether a failed load means the document doesn't exist (or isn't the reader's). */
export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404
