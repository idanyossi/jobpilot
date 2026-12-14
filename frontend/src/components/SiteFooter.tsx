import { useId, type ReactNode } from 'react'
import { useSession } from '../session/session'
import { AUTHOR } from '../site'
import Container from './Container'
import { ArrowUpIcon } from './icons'
import { PenStroke } from './PenMarks'
import TextLink from './TextLink'

/**
 * The footer of every page, on the Desk surface. On a phone it reads top to
 * bottom; from `md` the link groups sit beside the brand and the credit.
 */
export default function SiteFooter() {
  const signedIn = useSession().session.status === 'signed-in'
  return (
    // English and left to right on every page, the Hebrew one included.
    <footer lang="en" dir="ltr" className="border-t border-rule bg-desk text-small">
      <Container className="py-12">
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:grid-rows-[auto_1fr]">
          <div className="col-span-2">
            <p className="text-lead font-bold">JobPilot</p>
            <p className="mt-2 max-w-note text-graphite">
              Decide where to apply, tailor your resume from your real experience, and track every
              application.
            </p>
          </div>
          <LinkGroup label="JobPilot">
            <FooterLink to="/#how-it-works">How it works</FooterLink>
            <FooterLink to="/#demo">Try the demo</FooterLink>
            {signedIn ? (
              <FooterLink to="/app">Open app</FooterLink>
            ) : (
              <>
                <FooterLink to="/signup">Sign up</FooterLink>
                <FooterLink to="/login">Log in</FooterLink>
              </>
            )}
          </LinkGroup>
          <LinkGroup label="Legal">
            <FooterLink to="/privacy">Privacy</FooterLink>
            <FooterLink to="/terms">Terms</FooterLink>
            <FooterLink to="/accessibility">Accessibility</FooterLink>
          </LinkGroup>
          <div className="col-span-2">
            <p className="text-graphite">Built by</p>
            <p className="inline-block font-serif text-lead italic">
              {AUTHOR.name}
              <PenStroke className="h-3 w-full" />
            </p>
            <ul className="flex gap-6">
              <li>
                <TextLink href={AUTHOR.github} variant="standalone">
                  GitHub
                </TextLink>
              </li>
              <li>
                <TextLink href={AUTHOR.linkedin} variant="standalone">
                  LinkedIn
                </TextLink>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 border-t border-rule pt-4">
          <p className="text-caption text-graphite">
            No analytics, and only a cookie to keep you logged in. Open source under the MIT
            licence.
          </p>
          <TextLink href="#top" variant="standalone">
            <ArrowUpIcon className="size-4" />
            Back to top
          </TextLink>
        </div>
      </Container>
    </footer>
  )
}

/** A `<nav>` named by its visible label. */
function LinkGroup({ label, children }: { label: string; children: ReactNode }) {
  const id = useId()
  return (
    <nav aria-labelledby={id} className="md:row-span-2">
      <p id={id} className="font-bold">
        {label}
      </p>
      <ul className="mt-2">{children}</ul>
    </nav>
  )
}

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <li>
      <TextLink to={to} variant="standalone">
        {children}
      </TextLink>
    </li>
  )
}
