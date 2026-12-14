import type { ReactNode } from 'react'
import Container from '../../components/Container'
import Page from '../../components/Page'
import { PenOval, PenStroke } from '../../components/PenMarks'
import TextLink from '../../components/TextLink'

/** The words around the text, in each language a legal page is written in. */
const COPY = {
  en: {
    draft: 'Draft',
    notice: 'A lawyer reviews this page before JobPilot launches. Until then, it isn’t final.',
    updated: 'Last updated',
    locale: 'en-GB',
  },
  he: {
    draft: 'טיוטה',
    notice: 'עורך דין יבדוק את הדף הזה לפני ש־JobPilot יעלה לאוויר. עד אז, הנוסח אינו סופי.',
    updated: 'עודכן לאחרונה',
    locale: 'he-IL',
  },
}

type Props = {
  /** The h1. */
  heading: string
  /** The document title (the browser tab text). */
  title: string
  /** When the page last changed, as an ISO date (`LAST_UPDATED` in legal.ts). */
  updated: string
  lang?: keyof typeof COPY
  /** A link to the same page in another language, shown under the notice. */
  translation?: { to: string; lang: keyof typeof COPY; label: string }
  children: ReactNode
}

/**
 * A privacy, terms or accessibility page: heading, the draft notice, the
 * last-updated date and the running text (`.legal-text`, index.css). Hebrew
 * pages are right to left.
 */
export default function LegalPage({
  heading,
  title,
  updated,
  lang = 'en',
  translation,
  children,
}: Props) {
  const copy = COPY[lang]
  const date = new Intl.DateTimeFormat(copy.locale, { dateStyle: 'long' }).format(
    new Date(`${updated}T12:00:00`),
  )

  return (
    <Page title={title} lang={lang} dir={lang === 'he' ? 'rtl' : 'ltr'}>
      <Container className="py-16">
        <h1 className="w-fit">
          {heading}
          <PenStroke className="h-3 w-full" />
        </h1>

        {/* Visible on every legal page until the lawyer's review is done. */}
        <p className="mt-8 flex max-w-prose flex-wrap items-center gap-x-4 gap-y-2">
          <strong className="relative px-4 py-1 font-serif text-lead font-normal text-pen italic [&:lang(he)]:not-italic">
            {copy.draft}
            <PenOval className="absolute inset-0 size-full" />
          </strong>
          <span className="min-w-0 flex-1 basis-60">{copy.notice}</span>
        </p>

        <p className="mt-6 text-small text-graphite">
          {copy.updated}: <time dateTime={updated}>{date}</time>
        </p>

        {/* A quiet inline link, not a focal point (the author's call). */}
        {translation && (
          <p className="mt-2 text-small">
            <TextLink
              to={translation.to}
              lang={translation.lang}
              hrefLang={translation.lang}
              dir={translation.lang === 'he' ? 'rtl' : 'ltr'}
            >
              {translation.label}
            </TextLink>
          </p>
        )}

        <div className="legal-text">{children}</div>
      </Container>
    </Page>
  )
}
