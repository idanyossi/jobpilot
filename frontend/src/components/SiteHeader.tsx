import { Link } from 'react-router'
import { ButtonLink } from './Button'
import Container from './Container'
import TextLink from './TextLink'
import ThemeToggle from './ThemeToggle'

/**
 * The header of every page: wordmark, theme toggle, log in and sign up. From
 * `md` it also links to two landing sections; a phone just scrolls.
 */
export default function SiteHeader() {
  return (
    <header>
      <Container className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        {/* The wordmark is the one link without an underline: it's a logo. */}
        <Link
          to="/"
          className="inline-flex min-h-12 items-center text-lead font-bold text-ink no-underline"
        >
          JobPilot
        </Link>
        <nav aria-label="Landing page" className="hidden gap-6 text-small md:ms-auto md:flex">
          <TextLink to="/#how-it-works" variant="standalone">
            How it works
          </TextLink>
          <TextLink to="/#how-its-built" variant="standalone">
            How it’s built
          </TextLink>
        </nav>
        <div className="flex flex-wrap items-center gap-3 sm:gap-6">
          <ThemeToggle />
          <TextLink to="/login" variant="standalone" className="text-small">
            Log in
          </TextLink>
          <ButtonLink to="/signup">Sign up</ButtonLink>
        </div>
      </Container>
    </header>
  )
}
