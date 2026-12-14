import { useCurrentSection } from '../useCurrentSection'
import { ButtonLink } from './Button'
import Container from './Container'
import TextLink from './TextLink'
import ThemeToggle from './ThemeToggle'
import Wordmark from './Wordmark'
import { useSession } from '../session/session'

/** The landing sections the header links to, in page order. */
const SECTIONS = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'how-its-built', label: 'How it’s built' },
]
const SECTION_IDS = SECTIONS.map((section) => section.id)

/**
 * The header of every public page: monogram and wordmark, theme toggle, and
 * log in and sign up, or "Open app" when signed in (while the session is
 * being checked, the signed-out links show, as most visitors are). From `md` it also links to two landing sections, marking the one in
 * view; a phone just scrolls.
 */
export default function SiteHeader() {
  const current = useCurrentSection(SECTION_IDS)
  const signedIn = useSession().session.status === 'signed-in'

  return (
    // English and left to right on every page, the Hebrew one included.
    <header lang="en" dir="ltr">
      <Container className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Wordmark to="/" />
        <nav aria-label="Landing page" className="hidden gap-6 text-small md:ms-auto md:flex">
          {SECTIONS.map(({ id, label }) => (
            <TextLink
              key={id}
              to={`/#${id}`}
              variant="standalone"
              aria-current={current === id ? 'location' : undefined}
            >
              {label}
            </TextLink>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <ThemeToggle />
          {signedIn ? (
            <ButtonLink to="/app" compact>
              Open app
            </ButtonLink>
          ) : (
            <>
              <TextLink to="/login" variant="standalone" className="text-small">
                Log in
              </TextLink>
              <ButtonLink to="/signup" compact>
                Sign up
              </ButtonLink>
            </>
          )}
        </div>
      </Container>
    </header>
  )
}
