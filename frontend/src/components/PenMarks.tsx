/**
 * The static marks drawn "with the pen" (docs/design/README.md). Decorative,
 * so hidden from assistive tech; anything they surround or underline is text.
 */
type Props = {
  /** Size and position. */
  className?: string
}

/** A hand-drawn ring around a number. Lay it over the number's box. */
export function PenRing({ className }: Props) {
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
      <path d="M40 6C22 1 5 14 4 32s11 29 28 28 29-13 28-29C59 17 48 7 33 6c-5 0-10 1-14 4" />
    </svg>
  )
}

/** The stroke under the "Built by" signature. It stretches to its box. */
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
      <path d="M2 9C38 4 82 2 120 4s30 4 38-1" />
    </svg>
  )
}
