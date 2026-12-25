import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import Container from '../components/Container'
import Page from '../components/Page'
import { useSession, type HomeNotice } from './session'

/**
 * Guards the app's pages. A signed-out visitor goes to login, which brings
 * them back here afterwards (`?next=`); someone who has just logged out goes
 * home. While the session is being checked, a short line says so.
 */
export default function RequireSession({ children }: { children: ReactNode }) {
  const { session } = useSession()
  const { pathname, search, hash, key } = useLocation()

  if (session.status === 'signed-out') {
    // Logged out from this very page: asking them to log in again would be odd.
    if (session.loggedOutAt === key) {
      const state: HomeNotice | undefined = session.accountDeleted
        ? { accountDeleted: true }
        : undefined
      return <Navigate to="/" replace state={state} />
    }
    const next = new URLSearchParams({ next: pathname + search + hash })
    return <Navigate to={`/login?${next}`} replace />
  }
  if (session.status === 'checking') {
    return (
      <Page title="JobPilot">
        <Container className="py-16">
          <p role="status">Checking that you’re logged in…</p>
        </Container>
      </Page>
    )
  }
  return children
}
