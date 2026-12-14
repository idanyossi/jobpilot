import type { ComponentProps } from 'react'
import { Link } from 'react-router'

/*
 * The primary button, the one button style of the design: Paper on Pen, Ink on
 * hover. 48 px tall, so it's a comfortable tap target. Forced colours drop the
 * fill, so there a border keeps it looking like a button.
 */
const primary =
  'inline-flex items-center justify-center rounded-sm bg-pen text-small font-bold text-paper no-underline transition-colors hover:bg-ink forced-colors:border'
const regular = 'min-h-12 px-4'
/* For the header, beside text links: 32 px to look at, still 48 px to tap. */
const small =
  "relative min-h-8 px-3 after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"

/** For an action on this page. `type` is "button" unless you say "submit". */
export function Button({
  type = 'button',
  compact = false,
  className = '',
  ...props
}: ComponentProps<'button'> & { compact?: boolean }) {
  return (
    <button
      type={type}
      className={`${primary} ${compact ? small : regular} cursor-pointer ${className}`}
      {...props}
    />
  )
}

/** Looks like Button, but goes to another page, so it is a real link. */
export function ButtonLink({
  compact = false,
  className = '',
  ...props
}: ComponentProps<typeof Link> & { compact?: boolean }) {
  return <Link className={`${primary} ${compact ? small : regular} ${className}`} {...props} />
}
