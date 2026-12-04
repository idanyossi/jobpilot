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

/** Go dark (the theme toggle). */
export function MoonIcon(props: Props) {
  return (
    <Icon {...props}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </Icon>
  )
}

/** Go light (the theme toggle). */
export function SunIcon(props: Props) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4" />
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
