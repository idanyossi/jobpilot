import type { ReactNode } from 'react'
import { PenRing } from '../../components/PenMarks'
import Surface from '../../components/Surface'
import Section from './Section'

/** A real sequence (decide, tailor, track), so the one place with numbers. */
export default function HowItWorks() {
  return (
    <Section id="how-it-works" heading="What JobPilot does for you">
      <ol className="mt-8 grid gap-12 md:grid-cols-3 md:gap-8">
        <Step number={1} heading="Decide where to apply">
          <p className="mt-2">
            Save a job posting and get a match score from 0 to 100, with reasons that each point at
            a line of your experience.
          </p>
        </Step>
        <Step number={2} heading="Tailor your resume">
          <p className="mt-2">
            Get resume bullets rewritten for that posting. Each one cites the experience it came
            from.
          </p>
          <TailoredBulletSample />
        </Step>
        <Step number={3} heading="Track every application">
          <p className="mt-2">
            Connect Gmail, and JobPilot updates each application as replies arrive: applied, next
            round, offer, rejected or withdrawn.
          </p>
        </Step>
      </ol>
    </Section>
  )
}

function Step({
  number,
  heading,
  children,
}: {
  number: number
  heading: string
  children: ReactNode
}) {
  return (
    <li>
      <p className="relative flex size-16 items-center justify-center font-serif text-score lining-nums">
        <PenRing className="absolute inset-0" />
        {number}
      </p>
      <h3 className="mt-4">{heading}</h3>
      {children}
    </li>
  )
}

/** A tailored bullet and the line of experience it cites, highlighted. */
function TailoredBulletSample() {
  return (
    <Surface as="figure" className="mt-6">
      <p className="font-serif text-experience">
        Cut a checkout API’s response time by 80% with query indexes and caching.
      </p>
      <figcaption className="mt-3 text-caption text-graphite">
        From:
        <em className="mt-1 block border-s-3 border-pen bg-highlighter px-2 py-1 font-serif text-ink">
          Cut checkout API latency from 900 ms to 180 ms…
        </em>
      </figcaption>
    </Surface>
  )
}
