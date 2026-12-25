import { useState } from 'react'
import { useLocation } from 'react-router'
import { APP_HOME, useSession } from '../session/session'
import { Button } from './Button'
import Container from './Container'
import TextLink from './TextLink'
import ThemeToggle from './ThemeToggle'
import Wordmark from './Wordmark'

/** The app's pages, in the order the header lists them. */
const PAGES = [
  { to: '/app/experience', label: 'Experience' },
  { to: '/app/postings', label: 'Job postings' },
  { to: '/app/settings', label: 'Settings' },
]

/**
 * The header of the signed-in app: monogram and wordmark, the app's pages
 * (the one shown is marked), theme toggle and Log out. The same shape as the
 * site header, so moving between the two feels like one place.
 */
export default function AppHeader() {
  const { pathname } = useLocation()
  const { logOut } = useSession()
  const [failed, setFailed] = useState(false)

  async function logOutAndLeave() {
    setFailed(false)
    try {
      // The app's guard then takes the reader to the home page.
      await logOut()
    } catch {
      setFailed(true)
    }
  }

  return (
    <header lang="en" dir="ltr">
      <Container className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Wordmark to={APP_HOME} />
        <nav aria-label="App" className="flex gap-6 text-small md:ms-auto">
          {PAGES.map(({ to, label }) => (
            <TextLink
              key={to}
              to={to}
              variant="standalone"
              // A document's or posting's pages belong to their section too.
              aria-current={pathname === to || pathname.startsWith(`${to}/`) ? 'page' : undefined}
            >
              {label}
            </TextLink>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <ThemeToggle />
          <Button compact onClick={logOutAndLeave}>
            Log out
          </Button>
        </div>
      </Container>
      <Container>
        {/* Empty until logging out fails; announced when it fills. */}
        <div role="alert">
          {failed && (
            <p className="mb-3 text-small">
              Couldn’t log out: JobPilot didn’t answer. Check your connection and try again.
            </p>
          )}
        </div>
      </Container>
    </header>
  )
}
