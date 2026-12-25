import { useLocation } from 'react-router'
import { ApiError } from '../../../api'
import { Button } from '../../../components/Button'
import TextLink from '../../../components/TextLink'
import { UNREACHABLE } from './wording'

/**
 * What a page says when loading failed: logged out elsewhere (log in again
 * and come back), or the API didn't answer (try again).
 */
export default function LoadProblem({
  error,
  retry,
  what = 'your experience',
}: {
  error: unknown
  retry: () => void
  /** What the reader was loading, to finish "to see …". */
  what?: string
}) {
  const { pathname, search } = useLocation()

  if (error instanceof ApiError && error.status === 401) {
    const next = new URLSearchParams({ next: pathname + search })
    return (
      <p className="mt-6 max-w-prose">
        You’re no longer logged in. <TextLink to={`/login?${next}`}>Log in again</TextLink> to see{' '}
        {what}.
      </p>
    )
  }
  return (
    <div className="mt-6 grid max-w-prose justify-items-start gap-4">
      <p>{UNREACHABLE}</p>
      <Button onClick={retry}>Try again</Button>
    </div>
  )
}
