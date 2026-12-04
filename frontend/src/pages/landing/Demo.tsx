import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { PenArrow, PenRing } from '../../components/PenMarks'
import Surface from '../../components/Surface'
import Section from './Section'
import { EXPERIENCE, POSTINGS, SEEKER, type JobPosting } from './demo/demoData'
import { announcement, citedBy, gapLine, scoreWord } from './demo/wording'

/**
 * The interactive Match demo (ticket #30). Entirely client-side: picking a
 * Job posting shows its Match score and Match reasons, and highlights the
 * Experience lines each reason cites. Layout, copy and motion:
 * docs/design/README.md, "Demo" and "The bold element".
 */
export default function Demo() {
  const [posting, setPosting] = useState(POSTINGS[0])
  // Empty until the visitor changes the selection, so the page doesn't
  // announce anything on load.
  const [message, setMessage] = useState('')
  // The Match reason under the pointer, whose lines alone stay marked.
  const [hovered, setHovered] = useState<number | null>(null)
  const marks = useFirstView<HTMLDivElement>()

  function choose(next: JobPosting) {
    setPosting(next)
    setHovered(null)
    setMessage(announcement(SEEKER, next))
  }

  return (
    <Section id="demo" className="border-t border-rule bg-desk" heading="Try it on a sample resume">
      <p className="mt-4 max-w-prose">
        Tal Arbel is a fictional backend developer. Pick a job posting to see how well it matches
        Tal’s experience, and which lines back each reason.
      </p>
      <p className="mt-2 text-caption text-graphite">
        Sample data. Tal and all three companies are made up.
      </p>

      <PostingPicker selected={posting} onChoose={choose} />

      <div
        ref={marks.ref}
        data-marks={marks.waiting ? 'waiting' : undefined}
        className="mt-12 grid gap-12 lg:grid-cols-11 lg:gap-8"
      >
        <Result key={posting.id} posting={posting} hovered={hovered} onHover={setHovered} />
        <ExperienceSheet key={`sheet-${posting.id}`} posting={posting} hovered={hovered} />
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {message}
      </p>
    </Section>
  )
}

/** A native radio group: Tab reaches it, arrow keys move between postings. */
function PostingPicker({
  selected,
  onChoose,
}: {
  selected: JobPosting
  onChoose: (posting: JobPosting) => void
}) {
  const name = useId()
  return (
    <fieldset className="mt-8">
      <legend className="text-small font-bold">Job posting</legend>
      <div className="mt-3 grid gap-3 md:grid-cols-3">
        {POSTINGS.map((posting) => (
          <label
            key={posting.id}
            className="flex min-h-12 cursor-pointer items-start gap-3 rounded-sm border border-rule bg-sheet p-4 transition-colors duration-quick hover:border-pen has-checked:border-pen has-checked:ring-1 has-checked:ring-pen"
          >
            <input
              type="radio"
              name={name}
              value={posting.id}
              checked={posting.id === selected.id}
              onChange={() => onChoose(posting)}
              // Named by company and title; the summary is its description.
              aria-labelledby={`${name}-${posting.id}-company ${name}-${posting.id}-title`}
              aria-describedby={`${name}-${posting.id}-summary`}
              className="mt-1 size-4 shrink-0 accent-pen"
            />
            <span className="min-w-0">
              <span id={`${name}-${posting.id}-company`} className="block font-bold">
                {posting.company}
              </span>
              <span id={`${name}-${posting.id}-title`} className="block text-small">
                {posting.title}
              </span>
              <span
                id={`${name}-${posting.id}-summary`}
                className="mt-2 block text-caption text-graphite"
              >
                {posting.summary}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Result({
  posting,
  hovered,
  onHover,
}: {
  posting: JobPosting
  hovered: number | null
  onHover: (reason: number | null) => void
}) {
  const { score, reasons, gaps } = posting.match
  const labelId = useId()
  const gap = gapLine(SEEKER, gaps)
  return (
    <div className="result-swap min-w-0 lg:col-span-5">
      <div className="flex items-center gap-4">
        {/* The words beside it say the score, so the ringed number is hidden. */}
        <p
          aria-hidden="true"
          className="relative flex size-16 shrink-0 items-center justify-center font-serif text-score lining-nums tabular-nums"
        >
          <PenRing draw className="absolute inset-0" />
          {score}
        </p>
        <div>
          <p className="text-lead font-bold">{scoreWord(score)}</p>
          <p className="text-small text-graphite lining-nums tabular-nums">
            Match score {score} out of 100
          </p>
        </div>
      </div>

      <p id={labelId} className="mt-8 font-bold">
        Match reasons
      </p>
      {/* Numbered by hand, so the pen can ring the hovered reason's number.
          Hovering is visual only: reasons aren't controls, so the cursor
          stays an arrow rather than the text I-beam. */}
      <ol
        aria-labelledby={labelId}
        className="mt-2 cursor-default space-y-1"
        onMouseLeave={() => onHover(null)}
      >
        {reasons.map((reason, index) => {
          const number = index + 1
          const dimmed = hovered !== null && hovered !== number
          return (
            <li
              key={reason.text}
              onMouseEnter={() => onHover(number)}
              className={`flex items-start gap-2 transition-colors duration-quick ${dimmed ? 'text-graphite' : ''}`}
            >
              <span className="relative flex size-8 shrink-0 items-center justify-center font-bold lining-nums">
                {hovered === number && <PenRing draw className="absolute inset-0" />}
                {number}.
              </span>
              <span className="min-w-0">{reason.text}</span>
            </li>
          )
        })}
      </ol>
      {gap && <p className="mt-4 text-graphite">{gap}</p>}

      <p
        aria-hidden="true"
        className="mt-8 hidden -rotate-2 items-center gap-2 font-serif text-lead text-pen italic lg:flex"
      >
        every line is real, nothing invented
        <PenArrow className="h-6 w-16 shrink-0" />
      </p>
    </div>
  )
}

function ExperienceSheet({ posting, hovered }: { posting: JobPosting; hovered: number | null }) {
  const headingId = useId()
  // For each Experience line, the numbers of the Match reasons that cite it.
  const citations = new Map<string, number[]>()
  posting.match.reasons.forEach((reason, index) => {
    for (const id of reason.cites) citations.set(id, [...(citations.get(id) ?? []), index + 1])
  })
  // The order in which cited lines are swept, top to bottom.
  const sweepOrder = EXPERIENCE.filter((line) => citations.has(line.id)).map((line) => line.id)

  return (
    // Turned −0.6°, as if laid on the desk (docs/design/README.md).
    <Surface
      as="section"
      aria-labelledby={headingId}
      className="min-w-0 lg:col-span-6 lg:rotate-[-0.6deg]"
    >
      <h3 id={headingId} className="font-sans text-small font-bold">
        Tal’s experience
      </h3>
      <ul className="mt-4 space-y-2 font-serif text-experience">
        {EXPERIENCE.map((line) => {
          const reasons = citations.get(line.id)
          if (!reasons) {
            return (
              <li
                key={line.id} // Forced colours would paint a transparent border, making this
                // line look cited, so there it takes the page's colour.
                className="border-s-3 border-transparent px-3 py-1 forced-colors:border-[color:Canvas]"
              >
                {line.text}
              </li>
            )
          }
          const faded = hovered !== null && !reasons.includes(hovered)
          return (
            <li key={line.id}>
              <mark
                style={{ '--sweep-order': sweepOrder.indexOf(line.id) } as CSSProperties}
                className={`highlighter-sweep block border-s-3 border-pen px-3 py-1 text-ink ${faded ? 'faded' : ''}`}
              >
                {line.text}{' '}
                <sup
                  aria-hidden="true"
                  className="ms-1 font-sans text-caption font-bold lining-nums"
                >
                  {reasons.join(', ')}
                </sup>
                <span className="sr-only">{citedBy(reasons)}</span>
              </mark>
            </li>
          )
        })}
      </ul>
    </Surface>
  )
}

/**
 * Holds the demo's marks until it first scrolls into view, so the opening
 * playthrough is seen. Without IntersectionObserver, or with reduced motion,
 * nothing waits.
 */
function useFirstView<T extends Element>() {
  const ref = useRef<T>(null)
  const [waiting, setWaiting] = useState(
    () =>
      typeof IntersectionObserver !== 'undefined' &&
      !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const element = ref.current
    if (!waiting || !element) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setWaiting(false)
          observer.disconnect()
        }
      },
      // Once its top is a quarter of the way up the screen.
      { rootMargin: '0px 0px -25% 0px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [waiting])

  return { ref, waiting }
}
