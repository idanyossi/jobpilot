import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import Container from '../../components/Container'
import type { HomeNotice } from '../../session/session'

const MESSAGE =
  'Your account is deleted. Your email, password, sessions, experience documents and job postings are gone from JobPilot, and you’re logged out.'

/**
 * Tells someone who has just deleted their account that it worked. The
 * status region is always there and starts empty: text put into a region
 * that is already on the page is announced, text that arrives with it often
 * isn't. The message is then taken out of the history entry, so a reload
 * doesn't show it again.
 */
export default function AccountDeletedNotice() {
  // Read once, when the page arrives.
  const { state } = useLocation()
  const [arrived] = useState(() => (state as HomeNotice | null)?.accountDeleted === true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!arrived) return
    // A moment after the empty region is on the page, so the text is announced.
    const timer = setTimeout(() => setMessage(MESSAGE), 50)
    // Out of the history entry, so a reload doesn't show it again. The
    // router keeps its own copy, so nothing re-renders.
    window.history.replaceState({ ...window.history.state, usr: null }, '')
    return () => clearTimeout(timer)
  }, [arrived])

  return (
    <div role="status" className="not-empty:pt-6">
      {message && (
        <Container>
          <p className="max-w-prose rounded-md border border-sheet-edge bg-sheet p-4 font-bold">
            {message}
          </p>
        </Container>
      )}
    </div>
  )
}
