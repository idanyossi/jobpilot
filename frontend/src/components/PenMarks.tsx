/**
 * The static marks drawn "with the pen" (docs/design/README.md). Decorative,
 * so hidden from assistive tech; anything they surround or underline is text.
 */
type Props = {
  /** Size and position. */
  className?: string
}

const RING = 'M40 6C22 1 5 14 4 32s11 29 28 28 29-13 28-29C59 17 48 7 33 6c-5 0-10 1-14 4'

/**
 * A hand-drawn ring around a number. Lay it over the number's box.
 * With `draw`, the ring draws itself once when it mounts (`mark`, ease-out);
 * give it a new `key` to draw it again. Reduced motion shows it drawn.
 */
export function PenRing({ className, draw = false }: Props & { draw?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={`text-pen ${className ?? ''}`}
    >
      <path d={RING} {...(draw && { pathLength: 1, className: 'pen-draw' })} />
    </svg>
  )
}

/**
 * A short pen arrow pointing toward the inline end, for a margin note. It
 * points the other way on a right-to-left page.
 */
export function PenArrow({ className }: Props) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`text-pen rtl:-scale-x-100 ${className ?? ''}`}
    >
      <path d="M2 16c12-8 26-11 40-8 6 1 12 3 18 6M50 6l10 8-12 4" />
    </svg>
  )
}

/**
 * An exclamation mark in a hand-drawn ring, before an error note: the same ring
 * as PenRing, in the note's colour. With `draw`, it draws itself once when it
 * mounts.
 */
export function PenAlert({ className, draw = false }: Props & { draw?: boolean }) {
  const drawn = draw ? { pathLength: 1, className: 'pen-draw' } : {}
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      className={className}
    >
      {/* Heavier than PenRing's, so the lines stay about 2 px at 24 px. */}
      <path d={RING} strokeWidth="5" {...drawn} />
      <path d="M34 18l-3 19M30 47v.5" strokeWidth="6" />
    </svg>
  )
}

/**
 * The stroke under the "Built by" signature and under a hovered standalone
 * link. It stretches to its box, keeping a 2 px line at any width.
 */
export function PenStroke({ className }: Props) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 160 12"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={`block text-pen ${className ?? ''}`}
    >
      <path d="M2 9C38 4 82 2 120 4s30 4 38-1" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/**
 * A hand-drawn oval around a word, like a reviewer ringing "Draft". Lay it
 * over the word's box; it stretches to fit, keeping a 2 px line.
 */
export function PenOval({ className }: Props) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={`text-pen ${className ?? ''}`}
    >
      <path
        d="M64 4C38 1 6 6 3 20s22 18 48 17 46-6 46-18S80 2 50 4c-8 1-15 3-19 6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
