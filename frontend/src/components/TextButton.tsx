import type { ComponentProps } from 'react'
import { PenStroke } from './PenMarks'

/**
 * A button that looks like a standalone TextLink: for a secondary action
 * beside the primary Button, such as "Delete" or "Keep it" (there is no
 * secondary button style; docs/design/components.md). It does something on
 * this page, so it is a `<button>`, not a link. 48 px tall to tap.
 */
export default function TextButton({
  type = 'button',
  className = '',
  children,
  ...props
}: ComponentProps<'button'>) {
  return (
    <button
      type={type}
      className={`pen-link relative inline-flex min-h-12 cursor-pointer items-center text-small after:absolute after:inset-y-0 after:-inset-x-1 after:content-[''] ${className}`}
      {...props}
    >
      <span className="pen-link-text inline-flex items-center gap-1">
        {children}
        <PenStroke className="pen-link-stroke rtl:-scale-x-100" />
      </span>
    </button>
  )
}
