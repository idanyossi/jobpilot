import { Link } from 'react-router'
import { useCurrentSection } from '../useCurrentSection'
import { ButtonLink } from './Button'
import Container from './Container'
import { PenRing } from './PenMarks'
import TextLink from './TextLink'
import ThemeToggle from './ThemeToggle'

/** The landing sections the header links to, in page order. */
const SECTIONS = [
  { id: 'how-it-works', label: 'How it works' },
  { id: 'how-its-built', label: 'How it’s built' },
]
const SECTION_IDS = SECTIONS.map((section) => section.id)

/**
 * The header of every page: monogram and wordmark, theme toggle, log in and
 * sign up. From `md` it also links to two landing sections, marking the one in
 * view; a phone just scrolls.
 */
export default function SiteHeader() {
  const current = useCurrentSection(SECTION_IDS)

  return (
    // English and left to right on every page, the Hebrew one included.
    <header lang="en" dir="ltr">
      <Container className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        {/* The one link without an underline: it's a logo. */}
        <Link
          to="/"
          className="inline-flex min-h-12 items-center gap-2 font-serif text-lead font-bold no-underline"
        >
          {/* Decorative: "JobPilot" names the link. */}
          <span aria-hidden="true" className="relative grid size-8 place-items-center">
            <PenRing className="absolute inset-0 size-full stroke-3" />J
          </span>
          JobPilot
        </Link>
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
          <TextLink to="/login" variant="standalone" className="text-small">
            Log in
          </TextLink>
          <ButtonLink to="/signup" compact>
            Sign up
          </ButtonLink>
        </div>
      </Container>
    </header>
  )
}
