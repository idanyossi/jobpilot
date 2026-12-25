import { useEffect, useState } from 'react'
import { api, ApiError } from '../../../api'

export type Load<T> =
  { status: 'loading' } | { status: 'loaded'; data: T } | { status: 'failed'; error: unknown }

/** How long to wait before asking again for data that is still changing. */
export const REFRESH_MS = 1500

type Options<T> = {
  /** While this holds for the loaded data, it is asked for again and again. */
  refreshWhile?: (data: T) => boolean
}

/**
 * Asks the API for `path` when the page mounts, and again on `retry()`.
 * Answers from an earlier path or attempt are ignored, so a slow answer can
 * never overwrite a newer one.
 *
 * With `refreshWhile`, the data also refreshes in the background: the page
 * keeps what it shows, and keeps trying if the API doesn't answer. `update()`
 * puts in newer data the page already has, such as an action's answer.
 */
export function useLoad<T>(
  path: string,
  { refreshWhile }: Options<T> = {},
): [Load<T>, () => void, (data: T) => void] {
  const [attempt, setAttempt] = useState(0)
  const key = `${path}#${attempt}`
  const [result, setResult] = useState<{ key: string; load: Load<T> }>()
  const load: Load<T> = result?.key === key ? result.load : { status: 'loading' }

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

  const refreshing = load.status === 'loaded' && !!refreshWhile?.(load.data)
  useEffect(() => {
    if (!refreshing || !result) return
    let current = true
    const timer = setTimeout(() => {
      api<T>(path).then(
        (data) => current && setResult({ key, load: { status: 'loaded', data } }),
        (error: unknown) => {
          if (!current) return
          // Logged out, or deleted, elsewhere: say so. Anything else may
          // pass, so keep the page; the copy starts the next wait.
          setResult(isGone(error) ? { key, load: { status: 'failed', error } } : { ...result })
        },
      )
    }, REFRESH_MS)
    // Any newer result, from here or from update(), drops this request.
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [path, key, refreshing, result])

  return [
    load,
    () => setAttempt((n) => n + 1),
    (data) => setResult({ key, load: { status: 'loaded', data } }),
  ]
}

/** Whether a failed load means the document doesn't exist (or isn't the reader's). */
export const isNotFound = (error: unknown) => error instanceof ApiError && error.status === 404

const isGone = (error: unknown) =>
  isNotFound(error) || (error instanceof ApiError && error.status === 401)
