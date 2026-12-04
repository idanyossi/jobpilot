/**
 * The static marks drawn "with the pen" (docs/design/README.md). Decorative,
 * so hidden from assistive tech; anything they surround or underline is text.
 */
type Props = {
  /** Size and position. */
  className?: string
}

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
      <path
        d="M40 6C22 1 5 14 4 32s11 29 28 28 29-13 28-29C59 17 48 7 33 6c-5 0-10 1-14 4"
        {...(draw && { pathLength: 1, className: 'pen-draw' })}
      />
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
