import type { ReactNode } from 'react'

/**
 * JobPilot's own icons, as inline SVG (ADR-0002). One style for all: a 24 px
 * grid, a 2 px stroke in the current text colour. They are decorative: the
 * control or text next to an icon carries the name.
 */
type Props = {
  /** Size and position. Set the size: it replaces the default `size-6`. */
  className?: string
}

function Icon({ className = 'size-6', children }: Props & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
    >
      {children}
    </svg>
  )
}

/** A half-filled circle: light and dark (the theme toggle). */
export function ContrastIcon(props: Props) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none" />
    </Icon>
  )
}

/** "Back to top". */
export function ArrowUpIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M12 19V5M6 11l6-6 6 6" />
    </Icon>
  )
}
